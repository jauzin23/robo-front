//go:build !windows

package app

type WindowEntry struct {
	Hwnd   uintptr `json:"hwnd"`
	Title  string  `json:"title"`
	IsGame bool    `json:"is_game"`
}

func (s *Service) GetOpenWindows() []WindowEntry {
	return nil
}

func (s *Service) FocusWindow(hwnd uintptr) bool {
	return false
}

func (s *Service) AlertFatalError() {}
func (s *Service) StopAlert() {}

func (s *Service) PreflightCheck(hwnd int) PreflightResult {
	return PreflightResult{OK: true, Code: 0, Message: "OK (non-Windows)"}
}
