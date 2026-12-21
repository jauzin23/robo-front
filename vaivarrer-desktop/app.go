package main

import (
	backendApp "vaivarrer-desktop/backend/app"
	"vaivarrer-desktop/backend/auth"
	"vaivarrer-desktop/backend/bot"
	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/updater"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type App struct {
	App     *backendApp.Service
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
		Bot:     bot.New(cfg),
		Auth:    auth.New(),
		Config:  cfg,
		Updater: updater.New(cfg, version),
		version: version,
	}
}

func (a *App) setup(app *application.App, mainWindow *application.WebviewWindow) {
	// Associar o encerramento do bot ao fecho da sessão na API
	a.Updater.SessionActive = a.Bot.IsRunning
	a.Bot.OnExit = func() {
		_ = a.Auth.CloseOpenSessionBestEffort()
	}

	// Alerta Windows sonoro e pulsação da barra de tarefas em caso de falha fatal
	a.Bot.OnFatalError = func() {
		a.App.AlertFatalError()
	}

	// Renovação automática do access token em sessões longas (SSE e capturas)
	a.Bot.RefreshAccessToken = func() (string, error) {
		session, err := a.Auth.SilentLogin()
		if err != nil {
			return "", err
		}
		return session.AccessToken, nil
	}

	a.Updater.SetWindow(mainWindow)
	a.Updater.SetApp(app)

	// Verificação de atualizações pré-arranque
	a.Updater.StartPreLaunchUpdateCheck("https://vaivarrer.jauzin23.com")
}

func (a *App) shutdown() {
	_ = a.Bot.Stop()
	_ = a.Auth.CloseOpenSessionBestEffort()
}
