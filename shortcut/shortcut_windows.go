//go:build windows

package shortcut

import (
	"errors"
	"fmt"
	"runtime"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	hotkeyID    = 1
	wmHotkey    = 0x0312
	wmQuit      = 0x0012
	modAlt      = 0x0001
	modControl  = 0x0002
	modNoRepeat = 0x4000
	vkSpace     = 0x20
)

var (
	user32             = windows.NewLazySystemDLL("user32.dll")
	kernel32           = windows.NewLazySystemDLL("kernel32.dll")
	registerHotKey     = user32.NewProc("RegisterHotKey")
	unregisterHotKey   = user32.NewProc("UnregisterHotKey")
	getMessage         = user32.NewProc("GetMessageW")
	postThreadMessage  = user32.NewProc("PostThreadMessageW")
	getCurrentThreadID = kernel32.NewProc("GetCurrentThreadId")
)

type point struct {
	x int32
	y int32
}

type message struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	point   point
	private uint32
}

type Shortcut struct {
	callback func()

	mu       sync.Mutex
	threadID uint32
	done     chan struct{}
}

func New(onPress func(), onToggle ...func()) *Shortcut {
	return &Shortcut{callback: onPress}
}

func (s *Shortcut) Start() error {
	s.mu.Lock()
	if s.done != nil {
		s.mu.Unlock()
		return nil
	}
	s.done = make(chan struct{})
	s.mu.Unlock()

	ready := make(chan error, 1)
	go s.run(ready)
	err := <-ready
	if err != nil {
		<-s.done
		s.mu.Lock()
		s.done = nil
		s.mu.Unlock()
	}
	return err
}

func (s *Shortcut) run(ready chan<- error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	defer close(s.done)

	threadID, _, _ := getCurrentThreadID.Call()
	// Ctrl+Alt+Space avoids Windows' built-in Alt+Space window menu.
	ok, _, callErr := registerHotKey.Call(0, hotkeyID,
		modControl|modAlt|modNoRepeat, vkSpace)
	if ok == 0 {
		ready <- fmt.Errorf("Ctrl+Alt+Space registration failed: %w", callErr)
		return
	}

	s.mu.Lock()
	s.threadID = uint32(threadID)
	s.mu.Unlock()
	ready <- nil

	defer unregisterHotKey.Call(0, hotkeyID)
	for {
		var msg message
		result, _, err := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(result) == -1 {
			_ = err
			return
		}
		if result == 0 {
			return
		}
		if msg.message == wmHotkey && msg.wParam == hotkeyID {
			go s.callback()
		}
	}
}

func (s *Shortcut) Stop() error {
	s.mu.Lock()
	threadID := s.threadID
	done := s.done
	s.mu.Unlock()
	if done == nil {
		return nil
	}
	if threadID == 0 {
		return errors.New("shortcut thread did not start")
	}
	ok, _, err := postThreadMessage.Call(uintptr(threadID), wmQuit, 0, 0)
	if ok == 0 {
		return fmt.Errorf("stop shortcut thread: %w", err)
	}
	<-done
	s.mu.Lock()
	s.done = nil
	s.threadID = 0
	s.mu.Unlock()
	return nil
}
