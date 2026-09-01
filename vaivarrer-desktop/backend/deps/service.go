package deps

import (
	"context"
)

// Status da infraestrutura nativa do bot.
// O bot utiliza SendInput nativo do Windows (sem dependência de drivers externos).
type Status struct {
	InterceptionInstalled string `json:"interceptionInstalled"` // "yes" (sempre pronto)
	CheckerReady          bool   `json:"checkerReady"`
	InstallerReady        bool   `json:"installerReady"`
}

type Service struct {
	ctx context.Context
}

func New() *Service {
	return &Service{}
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

// GetStatus devolve sempre o estado pronto (100% nativo Win32).
func (s *Service) GetStatus() Status {
	return Status{
		InterceptionInstalled: "yes",
		CheckerReady:          true,
		InstallerReady:        true,
	}
}

// InstallInterception mantido como no-op para compatibilidade retroativa.
func (s *Service) InstallInterception() error {
	return nil
}

// DownloadDependency mantido como no-op para compatibilidade retroativa.
func (s *Service) DownloadDependency(name string) error {
	return nil
}
