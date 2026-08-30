package updater

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/paths"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// ReleaseInfo informação sobre a versão mais recente
type ReleaseInfo struct {
	Version   string `json:"version"`
	Name      string `json:"name"`
	Body      string `json:"body"`
	Published string `json:"published"`
	Assets    []struct {
		Name               string `json:"name"`
		Size               int    `json:"size"`
		BrowserDownloadURL string `json:"browser_download_url"`
	} `json:"assets"`
}

type Service struct {
	ctx    context.Context
	config *config.Service
}

func New(cfg *config.Service) *Service {
	return &Service{config: cfg}
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

// CheckForAppUpdate verifica se há nova versão da aplicação desktop via API proxy.
// A API valida o token antes de consultar o GitHub (repo privado).
func (s *Service) CheckForAppUpdate(apiURL, accessToken, currentVersion string) (*ReleaseInfo, error) {
	endpoint := fmt.Sprintf("%s/updates/check?current=%s", apiURL, currentVersion)

	client := &http.Client{Timeout: 15 * time.Second}
	req, err := http.NewRequest("GET", endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("falha ao verificar updates: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return nil, nil // Sem updates disponíveis
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("API devolveu status %d", resp.StatusCode)
	}

	var info ReleaseInfo
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		return nil, fmt.Errorf("resposta inválida: %v", err)
	}

	return &info, nil
}

// DownloadAppUpdate descarrega o installer via API proxy (autenticado).
// Guarda numa pasta temporária e retorna o path para o installer.
func (s *Service) DownloadAppUpdate(apiURL, accessToken string, info *ReleaseInfo) (string, error) {
	// Encontrar o asset do installer (VaiVarrer-Setup.exe)
	var installerAsset struct {
		Name               string
		BrowserDownloadURL string
	}
	for _, a := range info.Assets {
		if filepath.Ext(a.Name) == ".exe" {
			installerAsset.Name = a.Name
			installerAsset.BrowserDownloadURL = a.BrowserDownloadURL
			break
		}
	}
	if installerAsset.Name == "" {
		return "", fmt.Errorf("installer não encontrado nos assets do release")
	}

	// Criar pasta temporária
	tmpDir := filepath.Join(paths.AppHomeDir(), "updates")
	_ = os.MkdirAll(tmpDir, 0755)
	destPath := filepath.Join(tmpDir, installerAsset.Name)

	// Construir URL de proxy
	endpoint := fmt.Sprintf(
		"%s/updates/download?asset_url=%s&filename=%s",
		apiURL,
		installerAsset.BrowserDownloadURL,
		installerAsset.Name,
	)

	client := &http.Client{Timeout: 10 * time.Minute}
	req, err := http.NewRequest("GET", endpoint, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("falha ao descarregar update: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download falhou com status %d", resp.StatusCode)
	}

	f, err := os.Create(destPath)
	if err != nil {
		return "", fmt.Errorf("falha ao criar ficheiro: %v", err)
	}
	defer f.Close()

	total := resp.ContentLength
	wc := &writeCounter{
		Total: total,
		OnProgress: func(progress int) {
			if s.ctx != nil {
				runtime.EventsEmit(s.ctx, "app:update:progress", map[string]any{
					"progress": progress,
					"version":  info.Version,
				})
			}
		},
	}

	if _, err := io.Copy(f, io.TeeReader(resp.Body, wc)); err != nil {
		return "", fmt.Errorf("falha durante download: %v", err)
	}

	return destPath, nil
}

// CheckStatus verifica o estado do modelo para o servidor seleccionado.
// Com a nova arquitectura, o modelo nunca fica em disco — este método
// verifica apenas se o servidor tem modelo disponível na API.
func (s *Service) CheckStatus(serverId, apiURL, accessToken string) string {
	if serverId == "" {
		return "no_server"
	}

	endpoint := fmt.Sprintf("%s/models", apiURL)
	client   := &http.Client{Timeout: 10 * time.Second}
	req, err := http.NewRequest("GET", endpoint, nil)
	if err != nil {
		return "error"
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := client.Do(req)
	if err != nil {
		return "error"
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "error"
	}

	var models []struct {
		ID        string `json:"id"`
		LatestBot *struct {
			ID string `json:"id"`
		} `json:"latest_bot"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&models); err != nil {
		return "error"
	}

	for _, m := range models {
		if m.ID == serverId {
			if m.LatestBot != nil {
				return "ready"
			}
			return "no_model"
		}
	}

	return "server_not_found"
}

// ─── helpers ──────────────────────────────────────────────────────────────────

type writeCounter struct {
	Total      int64
	Downloaded int64
	OnProgress func(int)
}

func (wc *writeCounter) Write(p []byte) (int, error) {
	n := len(p)
	wc.Downloaded += int64(n)
	if wc.Total > 0 {
		wc.OnProgress(int(float64(wc.Downloaded) / float64(wc.Total) * 100))
	}
	return n, nil
}

// ─── unused compatibility stub ────────────────────────────────────────────────
// Mantido para compatibilidade com chamadas existentes do frontend durante a migração.
// TODO: Remover após migração completa para Wails v3.

func (s *Service) DeleteBot(serverId string) error {
	// Com a nova arquitectura, não existe ficheiro local — noop.
	s.config.RemoveDownloadedBot(serverId)
	return nil
}

// Fetch e write helper usados pelo DownloadAppUpdate
var _ = bytes.NewReader
