package main

import (
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()

	err := wails.Run(&options.App{
		Title:             "Screenwrite",
		Width:             defaultOverlayWidth,
		Height:            initialOverlayHeight,
		MinWidth:          minimumOverlayWidth,
		MinHeight:         initialOverlayHeight,
		MaxWidth:          defaultOverlayWidth,
		MaxHeight:         maximumOverlayHeight,
		DisableResize:     true,
		Frameless:         true,
		StartHidden:       true,
		HideWindowOnClose: true,
		AlwaysOnTop:       true,
		BackgroundColour:  options.NewRGBA(0, 0, 0, 0),
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		OnStartup:  app.startup,
		OnDomReady: app.domReady,
		OnShutdown: app.shutdown,
		Bind: []interface{}{
			app,
		},
		Mac: &mac.Options{
			TitleBar:             mac.TitleBarHidden(),
			Appearance:           mac.NSAppearanceNameAqua,
			WebviewIsTransparent: true,
			// Wails maps this option to an NSVisualEffectView. Keep it off for
			// a fully clear host window rather than a frosted translucent one.
			WindowIsTranslucent: false,
			DisableZoom:         true,
		},
		Windows: &windows.Options{
			WebviewIsTransparent: true,
			WindowIsTranslucent:  true,
			DisableWindowIcon:    true,
			DisablePinchZoom:     true,
			Theme:                windows.Light,
			BackdropType:         windows.None,
		},
		Linux: &linux.Options{
			WindowIsTranslucent: true,
			WebviewGpuPolicy:    linux.WebviewGpuPolicyNever,
			ProgramName:         "screenwrite",
		},
	})
	if err != nil {
		println("Error:", err.Error())
	}
}
