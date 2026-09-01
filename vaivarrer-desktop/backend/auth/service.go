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

	"vaivarrer-desktop/backend/vault"
)

type SessionData struct {
	AccessToken  string `json:"accessToken"`
	RefreshToken string `json:"refreshToken"`
	LicenseKey   string `json:"licenseKey"`
}

type Service struct {
	ctx context.Context

	mu           sync.Mutex
	apiBaseURL   string
	refreshToken string
	accessToken  string
	licenseKey   string
}

func New() *Service {
	s := &Service{
		apiBaseURL: "https://vaivarrer.jauzin23.com",
	}
	// Tentar carregar credenciais previamente salvas no cofre seguro
	if creds, err := vault.LoadCredentials(); err == nil && creds != nil {
		s.refreshToken = creds.RefreshToken
		s.licenseKey = creds.LicenseKey
	}
	return s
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

func (s *Service) SetLicenseKey(key string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.licenseKey = key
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

func (s *Service) GetSavedLicenseKey() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.licenseKey != "" {
		return s.licenseKey
	}
	if creds, err := vault.LoadCredentials(); err == nil && creds != nil {
		s.licenseKey = creds.LicenseKey
		return s.licenseKey
	}
	return ""
}

// SaveSession guarda a sessão de forma encriptada no cofre seguro DPAPI.
func (s *Service) SaveSession(refreshToken, licenseKey string) error {
	s.mu.Lock()
	s.refreshToken = refreshToken
	if licenseKey != "" {
		s.licenseKey = licenseKey
	}
	lic := s.licenseKey
	s.mu.Unlock()

	return vault.SaveCredentials(refreshToken, lic)
}

// ClearSession apaga as credenciais de sessão do cofre e da memória.
func (s *Service) ClearSession() error {
	s.mu.Lock()
	s.refreshToken = ""
	s.accessToken = ""
	s.licenseKey = ""
	s.mu.Unlock()

	return vault.ClearCredentials()
}

func (s *Service) Clear() {
	_ = s.ClearSession()
}

// SilentLogin recupera o refresh token do cofre seguro e renova a sessão com a API.
func (s *Service) SilentLogin() (*SessionData, error) {
	s.mu.Lock()
	baseURL := s.apiBaseURL
	refresh := s.refreshToken
	licKey := s.licenseKey
	s.mu.Unlock()

	if refresh == "" {
		creds, err := vault.LoadCredentials()
		if err != nil || creds == nil || creds.RefreshToken == "" {
			return nil, fmt.Errorf("sem sessão salva")
		}
		refresh = creds.RefreshToken
		licKey = creds.LicenseKey

		s.mu.Lock()
		s.refreshToken = refresh
		s.licenseKey = licKey
		s.mu.Unlock()
	}

	client := &http.Client{Timeout: 15 * time.Second}
	refreshReq, err := http.NewRequest("POST", baseURL+"/auth/refresh", nil)
	if err != nil {
		return nil, err
	}
	refreshReq.Header.Set("Authorization", "Bearer "+refresh)
	refreshReq.Header.Set("x-refresh-in-body", "1")

	refreshResp, err := client.Do(refreshReq)
	if err != nil {
		return nil, fmt.Errorf("falha ao contactar servidor: %v", err)
	}
	defer refreshResp.Body.Close()

	if refreshResp.StatusCode < 200 || refreshResp.StatusCode >= 300 {
		_ = s.ClearSession()
		return nil, fmt.Errorf("sessão expirada ou inválida (status %d)", refreshResp.StatusCode)
	}

	var refreshBody struct {
		AccessToken  string `json:"accessToken"`
		RefreshToken string `json:"refreshToken"`
	}
	if err := json.NewDecoder(refreshResp.Body).Decode(&refreshBody); err != nil {
		return nil, fmt.Errorf("resposta de refresh inválida")
	}

	if refreshBody.AccessToken == "" {
		return nil, fmt.Errorf("sem access token na resposta")
	}

	s.mu.Lock()
	s.accessToken = refreshBody.AccessToken
	if refreshBody.RefreshToken != "" {
		s.refreshToken = refreshBody.RefreshToken
		refresh = refreshBody.RefreshToken
	}
	s.mu.Unlock()

	// Persistir novo refresh token no cofre
	_ = vault.SaveCredentials(refresh, licKey)

	return &SessionData{
		AccessToken:  refreshBody.AccessToken,
		RefreshToken: refresh,
		LicenseKey:   licKey,
	}, nil
}

// CloseOpenSessionBestEffort fecha a sessão aberta no backend.
// Chama-se no shutdown da app ou quando o bot termina.
func (s *Service) CloseOpenSessionBestEffort() error {
	s.mu.Lock()
	baseURL := s.apiBaseURL
	refresh := s.refreshToken
	s.mu.Unlock()

	if refresh == "" {
		if creds, err := vault.LoadCredentials(); err == nil && creds != nil {
			refresh = creds.RefreshToken
		}
	}

	if refresh == "" {
		return fmt.Errorf("sem refresh token")
	}

	client := &http.Client{Timeout: 10 * time.Second}

	// 1. Refresh para obter access token válido
	refreshReq, err := http.NewRequest("POST", baseURL+"/auth/refresh", nil)
	if err != nil {
		return err
	}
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
		lic := s.GetSavedLicenseKey()
		_ = vault.SaveCredentials(refreshBody.RefreshToken, lic)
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
