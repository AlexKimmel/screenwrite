package main

import "testing"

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
