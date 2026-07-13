//go:build darwin

package menubar

/*
#cgo LDFLAGS: -framework Cocoa

void screenwrite_menubar_start(void);
void screenwrite_menubar_stop(void);
*/
import "C"

import "sync"

var (
	callbackMu sync.RWMutex
	show       func()
	quit       func()
)

// MenuBar owns the macOS status item and its callbacks.
type MenuBar struct {
	onShow func()
	onQuit func()
}

func New(onShow, onQuit func()) *MenuBar {
	return &MenuBar{onShow: onShow, onQuit: onQuit}
}

func (m *MenuBar) Start() {
	callbackMu.Lock()
	show = m.onShow
	quit = m.onQuit
	callbackMu.Unlock()

	C.screenwrite_menubar_start()
}

func (m *MenuBar) Stop() {
	C.screenwrite_menubar_stop()

	callbackMu.Lock()
	show = nil
	quit = nil
	callbackMu.Unlock()
}

//export screenwriteMenubarShow
func screenwriteMenubarShow() {
	callbackMu.RLock()
	fn := show
	callbackMu.RUnlock()
	if fn != nil {
		go fn()
	}
}

//export screenwriteMenubarQuit
func screenwriteMenubarQuit() {
	callbackMu.RLock()
	fn := quit
	callbackMu.RUnlock()
	if fn != nil {
		go fn()
	}
}
