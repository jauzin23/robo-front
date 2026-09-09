package main

import (
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/out
var assets embed.FS

// Version é injetada em tempo de compilação pelo CI/CD via ldflags (ex: -X main.Version=v1.0.0)
var Version = "v1.0.0"

func main() {
	// Create an instance of the app structure
	app := NewApp(Version)

	// Create application with options
	err := wails.Run(&options.App{
		Title:         "VaiVarrer",
		Width:         1024,
		Height:        768,
		MinWidth:      380,
		MinHeight:     200,
		DisableResize: false,
		Fullscreen:    false,
		Frameless:     true,
		StartHidden:   true,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 27, G: 38, B: 54, A: 1},
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:   false,
			DisableWindowIcon:     false,
			ResizeDebounceMS:      10,
		},
		Bind: []interface{}{
			app.App,
			app.Deps,
			app.Bot,
			app.Auth,
			app.Config,
			app.Updater,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
