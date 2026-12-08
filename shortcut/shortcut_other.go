//go:build !darwin && !windows && !linux

package shortcut

import "errors"

type Shortcut struct{}

func New(func(), ...func()) *Shortcut { return &Shortcut{} }

func (*Shortcut) Start() error {
	return errors.New("global shortcuts are unsupported on this platform")
}

func (*Shortcut) Stop() error { return nil }
