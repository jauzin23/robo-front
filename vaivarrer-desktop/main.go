package main

import (
	"embed"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"vaivarrer-desktop/backend/bot"

	"vaivarrer-desktop/backend/hwid"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:frontend/out
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

// Version é injetada em tempo de build via ldflags (-X main.Version=vX.Y.Z)
var Version = "v1.2.3"

func createAssetHandler(assets embed.FS) http.Handler {
	subFS, err := fs.Sub(assets, "frontend/out")
	if err != nil {
		subFS = assets
	}
	baseHandler := application.AssetFileServerFS(assets)

	return http.HandlerFunc(func(rw http.ResponseWriter, req *http.Request) {
		reqPath := req.URL.Path
		isRSC := req.URL.Query().Has("_rsc") || req.Header.Get("RSC") == "1"
		trimmed := strings.Trim(reqPath, "/")

		if isRSC {
			targetFile := ""
			if trimmed == "" {
				targetFile = "index.txt"
			} else {
				targetFile = trimmed + ".txt"
			}

			if targetFile != "" {
				if data, err := fs.ReadFile(subFS, targetFile); err == nil {
					rw.Header().Set("Content-Type", "text/x-component; charset=utf-8")
					rw.WriteHeader(http.StatusOK)
					_, _ = rw.Write(data)
					return
				}
			}
		}

		// Resolução de rotas HTML estáticas (ex: /session -> session.html)
		if trimmed != "" && !strings.Contains(filepath.Base(trimmed), ".") {
			htmlFile := trimmed + ".html"
			if data, err := fs.ReadFile(subFS, htmlFile); err == nil {
				rw.Header().Set("Content-Type", "text/html; charset=utf-8")
				rw.WriteHeader(http.StatusOK)
				_, _ = rw.Write(data)
				return
			}
			subIndex := trimmed + "/index.html"
			if data, err := fs.ReadFile(subFS, subIndex); err == nil {
				rw.Header().Set("Content-Type", "text/html; charset=utf-8")
				rw.WriteHeader(http.StatusOK)
				_, _ = rw.Write(data)
				return
			}
		}

		// Fallback SPA para navegações sem extensão fora de _next (evita 404 no WebView2)
		if trimmed != "" && !strings.HasPrefix(trimmed, "_next/") && !strings.Contains(filepath.Base(trimmed), ".") {
			if data, err := fs.ReadFile(subFS, "index.html"); err == nil {
				rw.Header().Set("Content-Type", "text/html; charset=utf-8")
				rw.WriteHeader(http.StatusOK)
				_, _ = rw.Write(data)
				return
			}
		}

		baseHandler.ServeHTTP(rw, req)
	})
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--engine-check" {
		if err := bot.CheckEngine(); err != nil {
			println(err.Error())
			os.Exit(1)
		}
		return
	}
	// Pré-aquecer identificador HWID em background (latência 0ms na primeira chamada)
	go hwid.GetHWID()

	bot.SetVersion(Version)
	appCoordinator := NewApp(Version)

	app := application.New(application.Options{
		Name:        "VaiVarrer",
		Description: "VaiVarrer Desktop Application",
		Icon:        appIcon,
		Windows: application.WindowsOptions{
			AdditionalBrowserArgs: []string{
				"--disable-features=Translate,OptimizationHints,MediaRouter",
				"--renderer-process-limit=1",
			},
		},
		Services: []application.Service{
			application.NewService(appCoordinator.App),
			application.NewService(appCoordinator.Bot),
			application.NewService(appCoordinator.Auth),
			application.NewService(appCoordinator.Config),
			application.NewService(appCoordinator.Updater),
		},
		Assets: application.AssetOptions{
			Handler: createAssetHandler(assets),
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
		Name:                       "main",
		Title:                      "VaiVarrer",
		Width:                      1024,
		Height:                     768,
		MinWidth:                   380,
		MinHeight:                  200,
		DisableResize:              false,
		Hidden:                     false,
		Frameless:                  true,
		BackgroundColour:           application.NewRGBA(17, 18, 20, 255),
		DefaultContextMenuDisabled: true,
		DevToolsEnabled:            false,
		Windows: application.WindowsWindow{
			Theme:            application.Dark,
			ResizeDebounceMS: 10,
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
