package main

import (
	"context"
	"log"
	"sync"

	"screenwrite/menubar"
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

	mu           sync.Mutex
	hotkey       *shortcut.Shortcut
	menuBar      *menubar.MenuBar
	visible      bool
	overlayWidth int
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

	a.hotkey = shortcut.New(a.showOverlay)
	if err := a.hotkey.Start(); err != nil {
		// Keep the app usable when another program owns the shortcut.
		log.Printf("global shortcut unavailable: %v", err)
		a.showOverlay()
		runtime.EventsEmit(ctx, "overlay:shortcut-error", err.Error())
	}
}

func (a *App) shutdown(context.Context) {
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
	a.mu.Lock()
	if a.visible {
		a.mu.Unlock()
		a.revealOverlay()
		return
	}
	a.visible = true
	a.mu.Unlock()

	width, x, y := a.overlayGeometry()

	a.mu.Lock()
	a.overlayWidth = width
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

func (a *App) overlayGeometry() (width, x, y int) {
	screens, err := runtime.ScreenGetAll(a.ctx)
	if err != nil || len(screens) == 0 {
		return overlayGeometryForScreen(1440, 900)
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

	return overlayGeometryForScreen(screen.Size.Width, screen.Size.Height)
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
	height = max(initialOverlayHeight, min(height, maximumOverlayHeight))

	a.mu.Lock()
	width := a.overlayWidth
	visible := a.visible
	a.mu.Unlock()

	if visible {
		runtime.WindowSetSize(a.ctx, width, height)
	}
}

func (a *App) HideOverlay() {
	a.mu.Lock()
	a.visible = false
	a.mu.Unlock()

	// WindowHide is idempotent and leaves the process and global shortcut alive.
	runtime.WindowHide(a.ctx)
}
