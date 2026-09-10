package main

import (
	"embed"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/out
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

// Version é injetada em tempo de compilação pelo CI/CD via ldflags (ex: -X main.Version=v1.0.0)
var Version = "v0.1.8"

func main() {
	appCoordinator := NewApp(Version)

	app := application.New(application.Options{
		Name:        "VaiVarrer",
		Description: "VaiVarrer Desktop Application",
		Icon:        appIcon,
		Services: []application.Service{
			application.NewService(appCoordinator.App),
			application.NewService(appCoordinator.Deps),
			application.NewService(appCoordinator.Bot),
			application.NewService(appCoordinator.Auth),
			application.NewService(appCoordinator.Config),
			application.NewService(appCoordinator.Updater),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: "com.vaivarrer.desktop",
			OnSecondInstanceLaunch: func(data application.SecondInstanceData) {
				if appInstance := application.Get(); appInstance != nil {
					if w, ok := appInstance.Window.Get("main"); ok {
						w.Restore()
						w.Focus()
					}
				}
			},
		},
		OnShutdown: func() {
			appCoordinator.shutdown()
		},
	})

	mainWindow := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:             "main",
		Title:            "VaiVarrer",
		Width:            1024,
		Height:           768,
		MinWidth:         380,
		MinHeight:        200,
		Hidden:           true,
		Frameless:        true,
		BackgroundColour: application.NewRGBA(27, 38, 54, 255),
		Windows: application.WindowsWindow{
			Theme:            application.Dark,
			ResizeDebounceMS: 10,
		},
	})

	updaterWindow := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:             "updater",
		Title:            "VaiVarrer",
		URL:              "/?updater=1",
		Width:            420,
		Height:           180,
		MinWidth:         420,
		MinHeight:        180,
		MaxWidth:         420,
		MaxHeight:        180,
		Hidden:           true,
		Frameless:        true,
		BackgroundColour: application.NewRGBA(27, 38, 54, 255),
		Windows: application.WindowsWindow{
			Theme:            application.Dark,
			ResizeDebounceMS: 0,
		},
	})

	appCoordinator.setup(app, mainWindow, updaterWindow)

	if err := app.Run(); err != nil {
		println("Error:", err.Error())
	}
}
