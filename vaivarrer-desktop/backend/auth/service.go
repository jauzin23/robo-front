package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os/exec"
	"strings"
	"sync"
	"syscall"
	"time"
)

type Service struct {
	ctx context.Context

	mu           sync.Mutex
	apiBaseURL   string
	refreshToken string
	accessToken  string
}

func New() *Service {
	return &Service{
		apiBaseURL: "https://vaivarrer.jauzin23.com",
	}
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

func (s *Service) SetAPIBaseURL(url string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if url != "" {
		s.apiBaseURL = url
	}
}

func (s *Service) SetRefreshToken(token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refreshToken = token
}

func (s *Service) SetAccessToken(token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.accessToken = token
}

func (s *Service) GetAccessToken() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.accessToken
}

func (s *Service) GetAPIBaseURL() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.apiBaseURL
}

func (s *Service) Clear() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refreshToken = ""
	s.accessToken = ""
}

// CloseOpenSessionBestEffort fecha a sessão aberta no backend.
// Chama-se no shutdown da app ou quando o bot termina.
func (s *Service) CloseOpenSessionBestEffort() error {
	s.mu.Lock()
	baseURL := s.apiBaseURL
	refresh := s.refreshToken
	s.mu.Unlock()

	if refresh == "" {
		return fmt.Errorf("sem refresh token")
	}

	client := &http.Client{Timeout: 10 * time.Second}

	// 1. Refresh para obter access token válido
	refreshReq, _ := http.NewRequest("POST", baseURL+"/auth/refresh", nil)
	refreshReq.Header.Set("Authorization", "Bearer "+refresh)
	refreshReq.Header.Set("x-refresh-in-body", "1")

	refreshResp, err := client.Do(refreshReq)
	if err != nil {
		return fmt.Errorf("falha ao fazer refresh: %v", err)
	}
	defer refreshResp.Body.Close()

	if refreshResp.StatusCode < 200 || refreshResp.StatusCode >= 300 {
		return fmt.Errorf("refresh falhou com status: %d", refreshResp.StatusCode)
	}

	var refreshBody struct {
		AccessToken  string `json:"accessToken"`
		RefreshToken string `json:"refreshToken"`
	}
	_ = json.NewDecoder(refreshResp.Body).Decode(&refreshBody)
	if refreshBody.RefreshToken != "" {
		s.SetRefreshToken(refreshBody.RefreshToken)
	}
	if refreshBody.AccessToken == "" {
		return fmt.Errorf("sem access token na resposta do refresh")
	}

	// 2. Fechar sessão
	closeReq, _ := http.NewRequest("POST", baseURL+"/cliente/sessoes/fechar-aberta",
		bytes.NewReader([]byte("{}")))
	closeReq.Header.Set("Authorization", "Bearer "+refreshBody.AccessToken)
	closeReq.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(closeReq)
	if err != nil {
		return fmt.Errorf("falha ao fechar sessão: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("fechar sessão devolveu status %d", resp.StatusCode)
	}

	return nil
}

// GetHWID obtém o UUID do hardware via PowerShell.
func (s *Service) GetHWID() string {
	cmd := exec.Command("powershell", "-NoProfile", "-Command",
		"(Get-CimInstance -Class Win32_ComputerSystemProduct).UUID")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	output, err := cmd.Output()
	if err != nil {
		return "desktop-unknown"
	}
	uuid := strings.TrimSpace(string(output))
	if uuid == "" {
		return "desktop-unknown"
	}
	return uuid
}
