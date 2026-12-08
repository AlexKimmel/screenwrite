package main

import (
	"context"
	"log"
	"sync"
	"time"

	"screenwrite/menubar"
	"screenwrite/pointer"
	"screenwrite/shortcut"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	defaultOverlayWidth  = 680
	minimumOverlayWidth  = 360
	initialOverlayHeight = 86
	maximumOverlayHeight = 520
	screenEdgeMargin     = 24
)

// App owns the native window lifecycle. Message text never crosses into Go.
type App struct {
	ctx context.Context

	mu            sync.Mutex
	hotkey        *shortcut.Shortcut
	menuBar       *menubar.MenuBar
	visible       bool
	overlayWidth  int
	historyOffset int
	composerY     int
	pinned        bool
	animatePinned bool
	motion        uint64
	moving        bool
	pinnedLeft    bool
	avoidPointer  bool
	stopPointer   chan struct{}
}

func NewApp() *App {
	return &App{overlayWidth: defaultOverlayWidth}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

func (a *App) domReady(ctx context.Context) {
	a.ctx = ctx
	a.menuBar = menubar.New(a.showOverlay, func() {
		runtime.Quit(a.ctx)
	})
	a.menuBar.Start()

	a.stopPointer = make(chan struct{})
	go a.watchPointer()
	a.hotkey = shortcut.New(a.showOverlayFromShortcut, func() {
		runtime.EventsEmit(a.ctx, "overlay:toggle-pin")
	})
	if err := a.hotkey.Start(); err != nil {
		// Keep the app usable when another program owns the shortcut.
		log.Printf("global shortcut unavailable: %v", err)
		a.showOverlay()
		runtime.EventsEmit(ctx, "overlay:shortcut-error", err.Error())
	}
}

func (a *App) shutdown(context.Context) {
	if a.stopPointer != nil {
		close(a.stopPointer)
	}
	if a.menuBar != nil {
		a.menuBar.Stop()
	}
	if a.hotkey != nil {
		if err := a.hotkey.Stop(); err != nil {
			log.Printf("unregister global shortcut: %v", err)
		}
	}
}

func (a *App) showOverlay() {
	a.openOverlay(true)
}

func (a *App) showOverlayFromShortcut() {
	a.openOverlay(false)
}

func (a *App) openOverlay(allowPinned bool) {
	a.mu.Lock()
	if a.pinned && !allowPinned {
		a.mu.Unlock()
		return
	}
	a.avoidPointer = false
	a.motion++
	a.moving = false
	if a.visible {
		a.mu.Unlock()
		a.revealOverlay()
		return
	}
	a.visible = true
	a.historyOffset = 0
	a.mu.Unlock()

	width, x, y := a.overlayGeometry()

	a.mu.Lock()
	a.overlayWidth = width
	a.composerY = y
	a.mu.Unlock()

	runtime.WindowSetSize(a.ctx, width, initialOverlayHeight)
	runtime.WindowSetPosition(a.ctx, x, y)
	runtime.WindowSetAlwaysOnTop(a.ctx, true)
	a.revealOverlay()
}

func (a *App) revealOverlay() {
	// WindowShow maps to makeKeyAndOrderFront on macOS and also activates the
	// application. Keep visibility entirely on Wails' window API.
	runtime.WindowShow(a.ctx)
	runtime.EventsEmit(a.ctx, "overlay:show")
}

// ShowOverlay restores native keyboard focus when a pinned note is edited.
func (a *App) ShowOverlay() {
	a.showOverlay()
}

func (a *App) overlayGeometry() (width, x, y int) {
	return a.geometry(false)
}

func (a *App) geometry(pinned bool) (width, x, y int) {
	screens, err := runtime.ScreenGetAll(a.ctx)
	if err != nil || len(screens) == 0 {
		return noteGeometryForScreen(1440, 900, pinned)
	}

	screen := screens[0]
	for _, candidate := range screens {
		if candidate.IsCurrent {
			screen = candidate
			break
		}
		if candidate.IsPrimary {
			screen = candidate
		}
	}

	return noteGeometryForScreen(screen.Size.Width, screen.Size.Height, pinned)
}

func noteGeometryForScreen(screenWidth, screenHeight int, pinned bool) (width, x, y int) {
	if pinned {
		width = min(minimumOverlayWidth, screenWidth-screenEdgeMargin*2)
		return width, max(screenEdgeMargin, screenWidth-width-screenEdgeMargin), screenEdgeMargin
	}
	return overlayGeometryForScreen(screenWidth, screenHeight)
}

// SetPinnedOverlay keeps the same small native window and animates it into
// the corner. No note content leaves the webview or is saved to disk.
func (a *App) SetPinnedOverlay(pinned bool, height int, animate bool) {
	a.mu.Lock()
	if !pinned || !a.pinned {
		a.pinnedLeft = false
	}
	a.pinned = pinned
	a.historyOffset = 0
	a.animatePinned = animate
	left := a.pinnedLeft
	a.motion++
	motion := a.motion
	a.moving = true
	a.mu.Unlock()
	a.moveOverlay(pinned, height, animate, left, motion)
}

func (a *App) moveOverlay(pinned bool, height int, animate, left bool, motion uint64) {
	defer func() {
		a.mu.Lock()
		if a.motion == motion {
			a.moving = false
		}
		a.mu.Unlock()
	}()
	width, x, y := a.geometry(pinned)
	a.mu.Lock()
	if a.motion == motion && !pinned {
		a.composerY = y
	}
	a.mu.Unlock()
	if pinned && left {
		x = screenEdgeMargin
	}
	height = max(initialOverlayHeight, min(height, maximumOverlayHeight))
	startX, startY := runtime.WindowGetPosition(a.ctx)
	startWidth, startHeight := runtime.WindowGetSize(a.ctx)
	steps := 1
	if animate {
		steps = 18
	}
	for step := 1; step <= steps; step++ {
		a.mu.Lock()
		if a.motion != motion {
			a.mu.Unlock()
			return
		}
		t := float64(step) / float64(steps)
		t = 1 - (1-t)*(1-t)*(1-t)
		lerp := func(from, to int) int { return from + int(float64(to-from)*t) }
		a.overlayWidth = lerp(startWidth, width)
		runtime.WindowSetSize(a.ctx, a.overlayWidth, lerp(startHeight, height))
		runtime.WindowSetPosition(a.ctx, lerp(startX, x), lerp(startY, y))
		a.mu.Unlock()
		if step < steps {
			time.Sleep(16 * time.Millisecond)
		}
	}
}

// SetPinnedAvoidance pauses dodging while the user is composing a note.
func (a *App) SetPinnedAvoidance(enabled bool) {
	a.mu.Lock()
	a.avoidPointer = enabled
	a.mu.Unlock()
}

func pointerNearNote(px, py, x, y, width, height int) bool {
	const proximity = 64
	return px >= x-proximity && px <= x+width+proximity &&
		py >= y-proximity && py <= y+height+proximity
}

func (a *App) watchPointer() {
	ticker := time.NewTicker(50 * time.Millisecond)
	defer ticker.Stop()
	var lastMove time.Time
	for {
		select {
		case <-a.stopPointer:
			return
		case <-ticker.C:
		}
		a.mu.Lock()
		enabled := a.pinned && a.avoidPointer && a.visible && !a.moving
		a.mu.Unlock()
		if !enabled || time.Since(lastMove) < 700*time.Millisecond {
			continue
		}
		px, py, ok := pointer.Position()
		if !ok {
			continue
		}
		x, y := runtime.WindowGetPosition(a.ctx)
		width, height := runtime.WindowGetSize(a.ctx)
		if !pointerNearNote(px, py, x, y, width, height) {
			continue
		}
		a.mu.Lock()
		if !a.pinned || !a.avoidPointer || a.moving {
			a.mu.Unlock()
			continue
		}
		a.pinnedLeft = !a.pinnedLeft
		left := a.pinnedLeft
		a.motion++
		motion := a.motion
		animate := a.animatePinned
		a.moving = true
		a.mu.Unlock()
		// Move natively: an unfocused webview may throttle animation frames
		// and must not be responsible for moving the pinned window.
		a.moveOverlay(true, height, animate, left, motion)
		lastMove = time.Now()
	}
}

func overlayGeometryForScreen(screenWidth, screenHeight int) (width, x, y int) {
	width = min(defaultOverlayWidth, screenWidth-screenEdgeMargin*2)
	width = max(width, minimumOverlayWidth)
	x = max(screenEdgeMargin, (screenWidth-width)/2)
	y = max(screenEdgeMargin, screenHeight/4)
	return width, x, y
}

// ResizeOverlay follows the transient message stack without exposing a large,
// mostly transparent window that would intercept outside clicks.
func (a *App) ResizeOverlay(height int) {
	a.resizeOverlay(height, 0)
}

// HistorySpaceAbove limits the stack to the space above the editor so that
// expanding history never pushes the editor down at the top of the screen.
func (a *App) HistorySpaceAbove() int {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.pinned || !a.visible {
		return 0
	}
	return max(0, a.composerY-screenEdgeMargin-12)
}

// ResizeHistoryOverlay grows the native window upward by the exact offset
// of the composer inside the webview, preserving its position on screen.
func (a *App) ResizeHistoryOverlay(height, offset int) {
	a.resizeOverlay(height, max(0, offset))
}

func historyWindowPosition(currentY, previousOffset, offset int) (int, int) {
	anchorY := currentY + previousOffset
	offset = min(max(0, offset), max(0, anchorY-screenEdgeMargin))
	return anchorY - offset, offset
}

func (a *App) resizeOverlay(height, offset int) {
	height = max(initialOverlayHeight, min(height, maximumOverlayHeight))

	a.mu.Lock()
	defer a.mu.Unlock()
	width := a.overlayWidth
	visible := a.visible && !a.moving

	if visible {
		if !a.pinned && (offset > 0 || a.historyOffset > 0) {
			x, _ := runtime.WindowGetPosition(a.ctx)
			// Use the saved anchor, since native frame changes are queued on
			// macOS and reading their position back can lag behind rapid keys.
			y, appliedOffset := historyWindowPosition(a.composerY, 0, offset)
			a.historyOffset = appliedOffset
			runtime.WindowSetSize(a.ctx, width, height)
			runtime.WindowSetPosition(a.ctx, x, y)
			return
		}
		runtime.WindowSetSize(a.ctx, width, height)
	}
}

func (a *App) HideOverlay() {
	a.mu.Lock()
	if a.pinned {
		a.mu.Unlock()
		return
	}
	a.motion++
	a.moving = false
	a.visible = false
	a.mu.Unlock()

	// WindowHide is idempotent and leaves the process and global shortcut alive.
	runtime.WindowHide(a.ctx)
}
