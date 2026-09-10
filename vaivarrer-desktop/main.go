package main

import (
	"embed"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/out
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

// Version é injetada em tempo de compilação pelo CI/CD via ldflags (ex: -X main.Version=v1.0.0)
var Version = "v0.1.10"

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
		Width:            320,
		Height:           340,
		MinWidth:         320,
		MinHeight:        340,
		DisableResize:    true,
		Hidden:           false,
		Frameless:        true,
		BackgroundColour: application.NewRGBA(17, 18, 20, 255),
		Windows: application.WindowsWindow{
			Theme:            application.Dark,
			ResizeDebounceMS: 0,
		},
	})

	mainWindow.OnWindowEvent(events.Common.WindowClosing, func(e *application.WindowEvent) {
		app.Quit()
	})

	appCoordinator.setup(app, mainWindow)

	if err := app.Run(); err != nil {
		println("Error:", err.Error())
	}
}
