//go:build linux

package shortcut

/*
#cgo LDFLAGS: -lX11
#include <stdlib.h>

void *screenwrite_register_hotkey(void);
int screenwrite_wait_hotkey(void *handle);
void screenwrite_stop_hotkey(void *handle);
void screenwrite_free_hotkey(void *handle);
*/
import "C"

import (
	"errors"
	"sync"
	"unsafe"
)

type Shortcut struct {
	callback func()

	mu     sync.Mutex
	handle unsafe.Pointer
	done   chan struct{}
}

func New(onPress func(), onToggle ...func()) *Shortcut {
	return &Shortcut{callback: onPress}
}

func (s *Shortcut) Start() error {
	handle := C.screenwrite_register_hotkey()
	if handle == nil {
		return errors.New("Ctrl+Alt+Space registration failed (X11 unavailable or shortcut in use)")
	}

	s.mu.Lock()
	s.handle = handle
	s.done = make(chan struct{})
	s.mu.Unlock()

	go s.run(handle)
	return nil
}

func (s *Shortcut) run(handle unsafe.Pointer) {
	defer close(s.done)
	defer C.screenwrite_free_hotkey(handle)
	for C.screenwrite_wait_hotkey(handle) > 0 {
		go s.callback()
	}
}

func (s *Shortcut) Stop() error {
	s.mu.Lock()
	handle := s.handle
	done := s.done
	s.mu.Unlock()
	if handle == nil {
		return nil
	}
	C.screenwrite_stop_hotkey(handle)
	<-done
	return nil
}
