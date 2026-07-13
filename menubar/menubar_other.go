//go:build !darwin

package menubar

// MenuBar is a no-op on platforms without the macOS menu bar.
type MenuBar struct{}

func New(onShow, onQuit func()) *MenuBar {
	return &MenuBar{}
}

func (m *MenuBar) Start() {}

func (m *MenuBar) Stop() {}
