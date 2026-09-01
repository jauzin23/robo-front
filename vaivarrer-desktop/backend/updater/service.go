package updater

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/paths"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// ReleaseAsset representa um ficheiro associado a uma release do GitHub
type ReleaseAsset struct {
	ID                 int64  `json:"id"`
	Name               string `json:"name"`
	Size               int64  `json:"size"`
	URL                string `json:"url"`
	BrowserDownloadURL string `json:"browser_download_url"`
}

// ReleaseInfo informação sobre a versão mais recente
type ReleaseInfo struct {
	Version   string         `json:"version"`
	Name      string         `json:"name"`
	Body      string         `json:"body"`
	Published string         `json:"published"`
	Assets    []ReleaseAsset `json:"assets"`
}

type Service struct {
	ctx     context.Context
	config  *config.Service
	version string
}

func New(cfg *config.Service, version string) *Service {
	if version == "" {
		version = "v1.0.0"
	}
	return &Service{
		config:  cfg,
		version: version,
	}
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

// GetAppVersion devolve a versão atual compilada da aplicação desktop.
func (s *Service) GetAppVersion() string {
	if s.version == "" {
		return "v1.0.0"
	}
	return s.version
}

// CheckForAppUpdate verifica se há nova versão da aplicação desktop via API proxy.
func (s *Service) CheckForAppUpdate(apiURL, accessToken, currentVersion string) (*ReleaseInfo, error) {
	if currentVersion == "" {
		currentVersion = s.GetAppVersion()
	}

	endpoint := fmt.Sprintf("%s/updates/check?current=%s", strings.TrimRight(apiURL, "/"), currentVersion)

	client := &http.Client{Timeout: 15 * time.Second}
	req, err := http.NewRequest("GET", endpoint, nil)
	if err != nil {
		return nil, err
	}
	if accessToken != "" {
		req.Header.Set("Authorization", "Bearer "+accessToken)
	}

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("falha ao verificar updates: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusNoContent {
		return nil, nil
	}
	if resp.StatusCode == http.StatusServiceUnavailable || resp.StatusCode == http.StatusBadGateway {
		// Serviço de releases temporariamente indisponível ou PAT não configurado no servidor
		return nil, nil
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("API de atualizações devolveu status %d", resp.StatusCode)
	}

	var info ReleaseInfo
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		return nil, nil
	}

	if info.Version == "" {
		return nil, nil
	}

	return &info, nil
}

// DownloadAppUpdate descarrega o installer via API proxy com emissão de progresso em tempo real.
func (s *Service) DownloadAppUpdate(apiURL, accessToken string, info *ReleaseInfo) (string, error) {
	if info == nil {
		return "", fmt.Errorf("informação de release vazia")
	}

	var targetAsset *ReleaseAsset
	for i := range info.Assets {
		if strings.HasSuffix(strings.ToLower(info.Assets[i].Name), ".exe") {
			targetAsset = &info.Assets[i]
			break
		}
	}
	if targetAsset == nil {
		return "", fmt.Errorf("instalador .exe não encontrado nos assets da versão %s", info.Version)
	}

	tmpDir := filepath.Join(paths.AppHomeDir(), "updates")
	_ = os.MkdirAll(tmpDir, 0755)
	destPath := filepath.Join(tmpDir, targetAsset.Name)

	var endpoint string
	if targetAsset.ID > 0 {
		endpoint = fmt.Sprintf(
			"%s/updates/download?asset_id=%d&filename=%s",
			strings.TrimRight(apiURL, "/"),
			targetAsset.ID,
			targetAsset.Name,
		)
	} else {
		endpoint = fmt.Sprintf(
			"%s/updates/download?asset_url=%s&filename=%s",
			strings.TrimRight(apiURL, "/"),
			targetAsset.URL,
			targetAsset.Name,
		)
	}

	client := &http.Client{Timeout: 10 * time.Minute}
	req, err := http.NewRequest("GET", endpoint, nil)
	if err != nil {
		return "", err
	}
	if accessToken != "" {
		req.Header.Set("Authorization", "Bearer "+accessToken)
	}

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
		return "", fmt.Errorf("falha ao criar ficheiro temporário: %v", err)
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

// InstallAppUpdate executa o instalador em segundo plano e encerra o Wails de forma limpa.
func (s *Service) InstallAppUpdate(installerPath string) error {
	if _, err := os.Stat(installerPath); err != nil {
		return fmt.Errorf("instalador não encontrado em: %s", installerPath)
	}

	// Lançar Inno Setup em processo independente
	cmd := exec.Command(installerPath, "/SILENT", "/CLOSEAPPLICATIONS", "/RESTARTAPPLICATIONS")
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: syscall.CREATE_NEW_PROCESS_GROUP,
	}

	if err := cmd.Start(); err != nil {
		// Fallback de execução padrão
		cmdFallback := exec.Command(installerPath)
		if errFb := cmdFallback.Start(); errFb != nil {
			return fmt.Errorf("falha ao executar instalador: %v", errFb)
		}
	}

	// Encerrar a aplicação após curto delay para libertar os ficheiros
	go func() {
		time.Sleep(600 * time.Millisecond)
		if s.ctx != nil {
			runtime.Quit(s.ctx)
		} else {
			os.Exit(0)
		}
	}()

	return nil
}

// CheckStatus verifica se o servidor está configurado e disponível.
func (s *Service) CheckStatus(serverId string, latestVersion string) string {
	if serverId == "" {
		return "not_installed"
	}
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
