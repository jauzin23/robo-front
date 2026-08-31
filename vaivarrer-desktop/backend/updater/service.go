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
		return nil, nil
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
func (s *Service) DownloadAppUpdate(apiURL, accessToken string, info *ReleaseInfo) (string, error) {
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

	tmpDir := filepath.Join(paths.AppHomeDir(), "updates")
	_ = os.MkdirAll(tmpDir, 0755)
	destPath := filepath.Join(tmpDir, installerAsset.Name)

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

// CheckStatus verifica se o servidor está configurado e disponível.
func (s *Service) CheckStatus(serverId string, latestVersion string) string {
	if serverId == "" {
		return "not_installed"
	}
	// Na nova arquitectura zero-disk, o modelo fica disponível na API e é descarregado para a RAM no Start.
	return "ready"
}

// DownloadBot stub de compatibilidade (modelo é transferido em memória no StartBot).
func (s *Service) DownloadBot(serverId string, version string, url string) error {
	s.config.UpdateDownloadedBot(serverId, version, "memory")
	return nil
}

// DeleteBot stub de compatibilidade.
func (s *Service) DeleteBot(serverId string) error {
	s.config.RemoveDownloadedBot(serverId)
	return nil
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

var _ = bytes.NewReader
