package main

import (
	"strings"

	backendApp "vaivarrer-desktop/backend/app"
	"vaivarrer-desktop/backend/auth"
	"vaivarrer-desktop/backend/bot"
	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/deps"
	"vaivarrer-desktop/backend/updater"

	"github.com/wailsapp/wails/v3/pkg/application"
	pkgUpdater "github.com/wailsapp/wails/v3/pkg/updater"
)

type App struct {
	App     *backendApp.Service
	Deps    *deps.Service
	Bot     *bot.Service
	Auth    *auth.Service
	Config  *config.Service
	Updater *updater.Service

	version string
}

func NewApp(version string) *App {
	cfg := config.New()
	return &App{
		App:     backendApp.New(),
		Deps:    deps.New(),
		Bot:     bot.New(cfg),
		Auth:    auth.New(),
		Config:  cfg,
		Updater: updater.New(cfg, version),
		version: version,
	}
}

func (a *App) setup(app *application.App, mainWindow *application.WebviewWindow) {
	// Limpar qualquer sessão órfã de encerramentos abruptos anteriores
	go func() {
		_ = a.Auth.CloseOpenSessionBestEffort()
	}()

	// Associar o encerramento do bot ao fecho da sessão na API
	a.Bot.OnExit = func() {
		_ = a.Auth.CloseOpenSessionBestEffort()
	}

	// Alerta Windows sonoro e pulsação da barra de tarefas em caso de falha fatal
	a.Bot.OnFatalError = func() {
		a.App.AlertFatalError()
	}

	cleanVersion := strings.TrimPrefix(strings.TrimSpace(a.version), "v")
	apiProvider := &updater.VaiVarrerAPIProvider{
		BaseURL: "https://vaivarrer.jauzin23.com",
	}

	_ = app.Updater.Init(pkgUpdater.Config{
		CurrentVersion: cleanVersion,
		Providers:      []pkgUpdater.Provider{apiProvider},
		Window:         pkgUpdater.WindowNone,
	})

	a.Updater.SetWindow(mainWindow)
	a.Updater.SetApp(app)

	// Verificação de atualizações pré-arranque
	a.Updater.StartPreLaunchUpdateCheck("https://vaivarrer.jauzin23.com")
}

func (a *App) shutdown() {
	_ = a.Bot.Stop()
	_ = a.Auth.CloseOpenSessionBestEffort()
}
