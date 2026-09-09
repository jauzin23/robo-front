package main

import (
	"context"

	backendApp "vaivarrer-desktop/backend/app"
	"vaivarrer-desktop/backend/auth"
	"vaivarrer-desktop/backend/bot"
	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/deps"
	"vaivarrer-desktop/backend/updater"
)

type App struct {
	ctx context.Context

	App     *backendApp.Service
	Deps    *deps.Service
	Bot     *bot.Service
	Auth    *auth.Service
	Config  *config.Service
	Updater *updater.Service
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
	}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.App.Startup(ctx)
	a.Deps.Startup(ctx)
	a.Bot.Startup(ctx)
	a.Auth.Startup(ctx)
	a.Updater.Startup(ctx)

	// Clean up any stale session from prior abrupt termination
	go func() {
		_ = a.Auth.CloseOpenSessionBestEffort()
	}()

	// Link bot termination to session closure
	a.Bot.OnExit = func() {
		_ = a.Auth.CloseOpenSessionBestEffort()
	}

	// Verificação de atualizações pré-arranque (antes de abrir a janela principal)
	a.Updater.StartPreLaunchUpdateCheck("https://vaivarrer.jauzin23.com")
}

func (a *App) shutdown(ctx context.Context) {
	// 1. Explicitly stop the bot if it's running
	_ = a.Bot.Stop()
	
	// 2. Best effort to close the session on the server
	_ = a.Auth.CloseOpenSessionBestEffort()
}
