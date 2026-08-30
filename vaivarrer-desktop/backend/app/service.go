package app

import (
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type Service struct {
	ctx context.Context
}

func New() *Service {
	return &Service{}
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

func (s *Service) Exit() {
	if s.ctx == nil {
		return
	}
	runtime.Quit(s.ctx)
}

