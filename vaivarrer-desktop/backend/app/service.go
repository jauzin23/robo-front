package app

import (
	"context"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type Service struct {
	ctx context.Context
}

func New() *Service {
	return &Service{}
}

func (s *Service) ServiceStartup(ctx context.Context, options application.ServiceOptions) error {
	s.ctx = ctx
	return nil
}

func (s *Service) Exit() {
	if app := application.Get(); app != nil {
		app.Quit()
	}
}

