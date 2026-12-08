package main

import "testing"

func TestHistoryWindowKeepsEditorAnchored(t *testing.T) {
	y, offset := 225, 0
	for _, requested := range []int{70, 140, 201, 140, 70, 0, 70, 0} {
		y, offset = historyWindowPosition(y, offset, requested)
		if y+offset != 225 {
			t.Fatalf("editor moved to %d while browsing history", y+offset)
		}
		if offset != requested {
			t.Fatalf("got offset %d, want %d", offset, requested)
		}
	}

	y, offset = historyWindowPosition(225, 0, 400)
	if y != screenEdgeMargin || y+offset != 225 {
		t.Fatal("oversized history must stay on screen without moving the editor")
	}
	y, offset = historyWindowPosition(y, offset, 0)
	if y != 225 || offset != 0 {
		t.Fatal("leaving history must restore the original window position")
	}
}

func TestOpenShortcutIgnoredWhilePinned(t *testing.T) {
	app := NewApp()
	app.pinned = true
	app.visible = true
	app.avoidPointer = true
	app.moving = true
	app.motion = 7

	// No runtime context is needed: the shortcut must return before accessing
	// the native window or emitting an event that opens another composer.
	app.showOverlayFromShortcut()

	if !app.visible || !app.avoidPointer || !app.moving || app.motion != 7 {
		t.Fatal("the open shortcut changed the pinned window state")
	}
}

func TestPointerNearNote(t *testing.T) {
	for _, test := range []struct {
		name string
		x, y int
		want bool
	}{
		{"inside", 1100, 60, true},
		{"approaching from left", 976, 60, true},
		{"outside proximity", 975, 60, false},
		{"below note", 1100, 189, false},
		{"opposite corner", 30, 60, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			if got := pointerNearNote(test.x, test.y, 1040, 24, 360, 100); got != test.want {
				t.Fatalf("got %v, want %v", got, test.want)
			}
		})
	}
}

func TestOverlayGeometryForScreen(t *testing.T) {
	tests := []struct {
		name                    string
		screenWidth             int
		screenHeight            int
		wantWidth, wantX, wantY int
	}{
		{name: "desktop", screenWidth: 1440, screenHeight: 900, wantWidth: 680, wantX: 380, wantY: 225},
		{name: "narrow", screenWidth: 500, screenHeight: 700, wantWidth: 452, wantX: 24, wantY: 175},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			width, x, y := overlayGeometryForScreen(test.screenWidth, test.screenHeight)
			if width != test.wantWidth || x != test.wantX || y != test.wantY {
				t.Fatalf("got (%d, %d, %d), want (%d, %d, %d)",
					width, x, y, test.wantWidth, test.wantX, test.wantY)
			}
		})
	}
}

func TestPinnedNoteGeometry(t *testing.T) {
	for _, screen := range []struct{ width, height int }{{1440, 900}, {500, 700}} {
		width, x, y := noteGeometryForScreen(screen.width, screen.height, true)
		if width != 360 || x+width != screen.width-screenEdgeMargin || y != screenEdgeMargin {
			t.Fatalf("pinned note must be compact and inset from the top right: got (%d, %d, %d)", width, x, y)
		}
		wantWidth, wantX, wantY := overlayGeometryForScreen(screen.width, screen.height)
		width, x, y = noteGeometryForScreen(screen.width, screen.height, false)
		if width != wantWidth || x != wantX || y != wantY {
			t.Fatal("unpinning must restore the normal geometry")
		}
	}
}
