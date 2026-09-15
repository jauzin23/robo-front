package updater

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"vaivarrer-desktop/backend/config"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed build/bin/vaivarrer-updater.exe
var embeddedUpdater []byte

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
	Version       string         `json:"version"`
	Name          string         `json:"name"`
	Body          string         `json:"body"`
	Published     string         `json:"published"`
	Sha256AssetID *int64         `json:"sha256_asset_id,omitempty"`
	Assets        []ReleaseAsset `json:"assets"`
}

type VaiVarrerAPIProvider struct {
	BaseURL    string
	HTTPClient *http.Client
}

func (p *VaiVarrerAPIProvider) Check(ctx context.Context, currentVersion string) (*ReleaseInfo, error) {
	client := p.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}

	cleanCurrent := strings.TrimPrefix(strings.TrimSpace(currentVersion), "v")
	endpoint := fmt.Sprintf("%s/updates/check?current=%s", strings.TrimRight(p.BaseURL, "/"), cleanCurrent)

	httpReq, err := http.NewRequestWithContext(ctx, "GET", endpoint, nil)
	if err != nil {
		return nil, err
	}

	resp, err := client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("falha ao verificar updates: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNoContent || resp.StatusCode == http.StatusNotFound {
		return nil, nil // Aplicação já está atualizada
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("servidor de atualizações devolveu status %d", resp.StatusCode)
	}

	var info ReleaseInfo
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		return nil, fmt.Errorf("resposta JSON inválida: %w", err)
	}

	if info.Version == "" {
		return nil, nil
	}

	// Localizar o asset do binário
	var targetAsset *ReleaseAsset
	for i := range info.Assets {
		name := strings.ToLower(info.Assets[i].Name)
		if name == "vaivarrer-windows-amd64.exe" || name == "vaivarrer.exe" {
			targetAsset = &info.Assets[i]
			break
		}
	}
	if targetAsset == nil {
		// Fallback
		for i := range info.Assets {
			name := strings.ToLower(info.Assets[i].Name)
			if strings.HasSuffix(name, ".exe") && !strings.Contains(name, "setup") {
				targetAsset = &info.Assets[i]
				break
			}
		}
	}

	if targetAsset == nil {
		return nil, fmt.Errorf("binário executável não encontrado nos assets da release %s", info.Version)
	}
	info.Assets = []ReleaseAsset{*targetAsset}

	return &info, nil
}

func (p *VaiVarrerAPIProvider) Download(ctx context.Context, r *ReleaseInfo, dst io.Writer, onProgress func(written, total int64)) error {
	client := p.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Minute}
	}

	filename := r.Assets[0].Name
	endpoint := fmt.Sprintf("%s/updates/download?filename=%s", strings.TrimRight(p.BaseURL, "/"), filename)
	req, err := http.NewRequestWithContext(ctx, "GET", endpoint, nil)
	if err != nil {
		return err
	}

	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("falha ao iniciar download: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("download falhou com status %d", resp.StatusCode)
	}

	total := resp.ContentLength
	if total <= 0 && r.Assets[0].Size > 0 {
		total = r.Assets[0].Size
	}

	pw := &progressWriter{
		total:      total,
		onProgress: onProgress,
	}

	if _, err := io.Copy(dst, io.TeeReader(resp.Body, pw)); err != nil {
		return fmt.Errorf("falha ao transferir bytes da atualização: %w", err)
	}

	return nil
}

type progressWriter struct {
	written    int64
	total      int64
	onProgress func(written, total int64)
}

func (pw *progressWriter) Write(p []byte) (int, error) {
	n := len(p)
	pw.written += int64(n)
	if pw.onProgress != nil {
		pw.onProgress(pw.written, pw.total)
	}
	return n, nil
}

type Service struct {
	ctx      context.Context
	config   *config.Service
	version  string
	apiURL   string
	window   *application.WebviewWindow
	provider *VaiVarrerAPIProvider
	isReady  bool
	mu       sync.Mutex
}

func New(cfg *config.Service, version string) *Service {
	if version == "" {
		version = "v1.0.0"
	}
	return &Service{
		config:   cfg,
		version:  version,
		apiURL:   "https://vaivarrer.jauzin23.com",
		provider: &VaiVarrerAPIProvider{BaseURL: "https://vaivarrer.jauzin23.com"},
	}
}

func (s *Service) ServiceStartup(ctx context.Context, options application.ServiceOptions) error {
	s.ctx = ctx
	return nil
}

func (s *Service) SetWindow(w *application.WebviewWindow) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.window = w
}

func (s *Service) SetApp(a *application.App) {
	// Kept for backward compatibility
}

func (s *Service) GetAppVersion() string {
	if s.version == "" {
		return "v1.0.0"
	}
	return s.version
}

func (s *Service) IsReady() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.isReady
}

func (s *Service) checkForUpdate() (*ReleaseInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 7*time.Second)
	defer cancel()
	return s.provider.Check(ctx, s.GetAppVersion())
}

func (s *Service) downloadUpdate(rel *ReleaseInfo) (string, error) {
	localAppData := os.Getenv("LOCALAPPDATA")
	updateDir := filepath.Join(localAppData, "VaiVarrer", "updates")
	os.MkdirAll(updateDir, 0755)
	
	outPath := filepath.Join(updateDir, "vaivarrer-new.exe")
	f, err := os.Create(outPath)
	if err != nil {
		return "", err
	}
	defer f.Close()

	app := application.Get()
	
	err = s.provider.Download(context.Background(), rel, f, func(written, total int64) {
		if app != nil {
			pct := 0
			if total > 0 {
				pct = int(float64(written) / float64(total) * 100)
			}
			app.Event.Emit("app:update:progress", map[string]any{
				"progress":   pct,
				"downloaded": written,
				"total":      total,
				"version":    rel.Version,
			})
		}
	})

	if err != nil {
		return "", err
	}
	return outPath, nil
}

func (s *Service) applyUpdate(newExePath string) error {
	tempUpdater := filepath.Join(os.TempDir(), "vaivarrer-updater.exe")
	err := os.WriteFile(tempUpdater, embeddedUpdater, 0755)
	if err != nil {
		return err
	}

	exePath, err := os.Executable()
	if err != nil {
		return err
	}

	cmd := exec.Command(tempUpdater,
		"--wait-pid", fmt.Sprintf("%d", os.Getpid()),
		"--source", newExePath,
		"--target", exePath,
		"--relaunch",
	)
	err = cmd.Start()
	if err != nil {
		return err
	}

	if app := application.Get(); app != nil {
		app.Quit()
	} else {
		os.Exit(0)
	}
	return nil
}

func (s *Service) emitReady() {
	s.mu.Lock()
	s.isReady = true
	s.mu.Unlock()

	// Emissão imediata
	if app := application.Get(); app != nil {
		app.Event.Emit("app:updater:ready", nil)
	}

	// Re-emite periodicamente durante 4 segundos para garantir que o WebView do Next.js
	// apanha o evento mesmo se ainda estiver a montar/hidratar o listener
	go func() {
		for i := 0; i < 16; i++ {
			time.Sleep(250 * time.Millisecond)
			if app := application.Get(); app != nil {
				app.Event.Emit("app:updater:ready", nil)
			}
		}
	}()

	s.mu.Lock()
	if s.window != nil {
		s.window.Focus()
	}
	s.mu.Unlock()
}

func (s *Service) StartPreLaunchUpdateCheck(apiURL string) {
	if apiURL != "" {
		s.apiURL = apiURL
		s.provider.BaseURL = apiURL
	}
	go func() {
		// Watchdog de segurança: se ao fim de 10s não tiver havido início de download nem ready, força ready
		watchdogDone := make(chan struct{})
		defer close(watchdogDone)

		go func() {
			select {
			case <-time.After(10 * time.Second):
				s.emitReady()
			case <-watchdogDone:
			}
		}()

		time.Sleep(100 * time.Millisecond)
		app := application.Get()
		if app == nil {
			s.emitReady()
			return
		}
		// Check for update
		rel, err := s.checkForUpdate()
		if err != nil || rel == nil {
			s.emitReady()
			return
		}
		// Emit update started
		app.Event.Emit("app:update:started", map[string]any{"version": rel.Version})
		// Download
		path, err := s.downloadUpdate(rel)
		if err != nil {
			app.Event.Emit("app:update:error", fmt.Sprintf("Falha ao descarregar: %v", err))
			time.Sleep(2 * time.Second)
			s.emitReady()
			return
		}
		app.Event.Emit("app:update:installing", map[string]any{"version": rel.Version})
		time.Sleep(600 * time.Millisecond)
		if err := s.applyUpdate(path); err != nil {
			app.Event.Emit("app:update:error", fmt.Sprintf("Falha ao instalar: %v", err))
			time.Sleep(2 * time.Second)
			s.emitReady()
		}
		// applyUpdate quits the app, so we don't reach here on success
	}()
}

func (s *Service) CheckForAppUpdate(apiURL, accessToken, currentVersion string) (*ReleaseInfo, error) {
	if apiURL != "" {
		s.provider.BaseURL = apiURL
	}
	return s.checkForUpdate()
}

func (s *Service) DownloadAppUpdate(apiURL, accessToken string, info *ReleaseInfo) (string, error) {
	return s.downloadUpdate(info)
}

func (s *Service) InstallAppUpdate(installerPath string) error {
	return s.applyUpdate(installerPath)
}

func (s *Service) CheckStatus(serverId string, latestVersion string) string {
	if serverId == "" {
		return "not_installed"
	}
	return "ready"
}

func (s *Service) DownloadBot(serverId string, version string, url string) error {
	s.config.UpdateDownloadedBot(serverId, version, "memory")
	return nil
}

func (s *Service) DeleteBot(serverId string) error {
	s.config.RemoveDownloadedBot(serverId)
	return nil
}
