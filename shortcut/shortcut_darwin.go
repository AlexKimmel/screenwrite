//go:build darwin

package shortcut

/*
#cgo LDFLAGS: -framework Carbon
int screenwrite_register_hotkey(void);
void screenwrite_unregister_hotkey(void);
*/
import "C"

import (
	"fmt"
	"sync"
)

var (
	callbackMu  sync.RWMutex
	callback    func()
	pinCallback func()
)

type Shortcut struct {
	callback func()
	onToggle func()
	started  bool
}

func New(onPress func(), onToggle ...func()) *Shortcut {
	s := &Shortcut{callback: onPress}
	if len(onToggle) > 0 {
		s.onToggle = onToggle[0]
	}
	return s
}

func (s *Shortcut) Start() error {
	if s.started {
		return nil
	}
	callbackMu.Lock()
	callback = s.callback
	pinCallback = s.onToggle
	callbackMu.Unlock()

	if status := int(C.screenwrite_register_hotkey()); status != 0 {
		callbackMu.Lock()
		callback = nil
		pinCallback = nil
		callbackMu.Unlock()
		return fmt.Errorf("Option+Space or Shift+Option+M registration failed (OSStatus %d)", status)
	}
	s.started = true
	return nil
}

func (s *Shortcut) Stop() error {
	if !s.started {
		return nil
	}
	C.screenwrite_unregister_hotkey()
	callbackMu.Lock()
	callback = nil
	pinCallback = nil
	callbackMu.Unlock()
	s.started = false
	return nil
}

//export screenwritePinHotkeyPressed
func screenwritePinHotkeyPressed() {
	callbackMu.RLock()
	fn := pinCallback
	callbackMu.RUnlock()
	if fn != nil {
		go fn()
	}
}

//export screenwriteHotkeyPressed
func screenwriteHotkeyPressed() {
	callbackMu.RLock()
	fn := callback
	callbackMu.RUnlock()
	if fn != nil {
		go fn()
	}
}
