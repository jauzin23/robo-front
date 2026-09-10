package updater

import (
	"bufio"
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"vaivarrer-desktop/backend/config"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/updater"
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
	Version       string         `json:"version"`
	Name          string         `json:"name"`
	Body          string         `json:"body"`
	Published     string         `json:"published"`
	Sha256AssetID *int64         `json:"sha256_asset_id,omitempty"`
	Assets        []ReleaseAsset `json:"assets"`
}

// VaiVarrerAPIProvider implementa a interface updater.Provider do Wails v3
type VaiVarrerAPIProvider struct {
	BaseURL    string
	HTTPClient *http.Client
}

func (p *VaiVarrerAPIProvider) Name() string {
	return "vaivarrer-api"
}

func (p *VaiVarrerAPIProvider) Check(ctx context.Context, req updater.CheckRequest) (*updater.Release, error) {
	client := p.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}

	cleanCurrent := strings.TrimPrefix(strings.TrimSpace(req.CurrentVersion), "v")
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

	// Localizar o asset do binário Wails Bare
	var targetAsset *ReleaseAsset
	for i := range info.Assets {
		name := strings.ToLower(info.Assets[i].Name)
		if name == "vaivarrer-windows-amd64.exe" || name == "vaivarrer.exe" {
			targetAsset = &info.Assets[i]
			break
		}
	}
	if targetAsset == nil {
		// Fallback: qualquer .exe que não seja instalador Setup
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

	rel := &updater.Release{
		Version: strings.TrimPrefix(info.Version, "v"),
		Name:    info.Name,
		Notes:   info.Body,
		Artifact: updater.Artifact{
			Filename: targetAsset.Name,
			Size:     targetAsset.Size,
			Platform: "windows",
			Arch:     "amd64",
		},
	}

	// Tentar obter checksum SHA256 do servidor proxy
	shaURL := fmt.Sprintf("%s/updates/sha256", strings.TrimRight(p.BaseURL, "/"))
	shaReq, errSha := http.NewRequestWithContext(ctx, "GET", shaURL, nil)
	if errSha == nil {
		if shaResp, errResp := client.Do(shaReq); errResp == nil {
			if shaResp.StatusCode == http.StatusOK {
				scanner := bufio.NewScanner(shaResp.Body)
				for scanner.Scan() {
					line := strings.TrimSpace(scanner.Text())
					parts := strings.Fields(line)
					if len(parts) >= 2 {
						hashStr := parts[0]
						filePattern := strings.ToLower(parts[1])
						if strings.Contains(filePattern, "vaivarrer") && strings.HasSuffix(filePattern, ".exe") {
							if digestBytes, errHex := hex.DecodeString(hashStr); errHex == nil && len(digestBytes) == 32 {
								rel.Verification = &updater.Verification{
									DigestAlgo: "sha256",
									Digest:     digestBytes,
								}
								break
							}
						}
					}
				}
			}
			_ = shaResp.Body.Close()
		}
	}

	return rel, nil
}

func (p *VaiVarrerAPIProvider) Download(ctx context.Context, r *updater.Release, dst io.Writer, onProgress func(written, total int64)) error {
	client := p.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Minute}
	}

	endpoint := fmt.Sprintf("%s/updates/download?filename=%s", strings.TrimRight(p.BaseURL, "/"), r.Artifact.Filename)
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
	if total <= 0 && r.Artifact.Size > 0 {
		total = r.Artifact.Size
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
	ctx           context.Context
	config        *config.Service
	version       string
	apiURL        string
	app           *application.App
	window        *application.WebviewWindow
	updaterWindow *application.WebviewWindow
	provider      *VaiVarrerAPIProvider
	mu            sync.Mutex
}

func New(cfg *config.Service, version string) *Service {
	if version == "" {
		version = "v1.0.0"
	}
	return &Service{
		config:  cfg,
		version: version,
		apiURL:  "https://vaivarrer.jauzin23.com",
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

func (s *Service) SetUpdaterWindow(w *application.WebviewWindow) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.updaterWindow = w
}

func (s *Service) SetApp(a *application.App) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.app = a
}

func (s *Service) GetAppVersion() string {
	if s.version == "" {
		return "v1.0.0"
	}
	return s.version
}

// CheckForAppUpdate verifica se há nova versão da aplicação via API proxy
func (s *Service) CheckForAppUpdate(apiURL, accessToken, currentVersion string) (*ReleaseInfo, error) {
	if apiURL == "" {
		apiURL = s.apiURL
	}
	if currentVersion == "" {
		currentVersion = s.GetAppVersion()
	}

	p := &VaiVarrerAPIProvider{BaseURL: apiURL}
	rel, err := p.Check(context.Background(), updater.CheckRequest{
		CurrentVersion: currentVersion,
		Platform:       "windows",
		Arch:           "amd64",
	})
	if err != nil {
		return nil, err
	}
	if rel == nil {
		return nil, nil
	}

	return &ReleaseInfo{
		Version: rel.Version,
		Name:    rel.Name,
		Body:    rel.Notes,
		Assets: []ReleaseAsset{
			{
				Name: rel.Artifact.Filename,
				Size: rel.Artifact.Size,
			},
		},
	}, nil
}

// DownloadAppUpdate compatibilidade para download manual via frontend
func (s *Service) DownloadAppUpdate(apiURL, accessToken string, info *ReleaseInfo) (string, error) {
	if s.app == nil || s.app.Updater == nil {
		return "", fmt.Errorf("updater não inicializado")
	}
	err := s.app.Updater.DownloadAndInstall(context.Background())
	if err != nil {
		return "", err
	}
	return s.app.Updater.DownloadedPath(), nil
}

// InstallAppUpdate aciona o reinício com substituição atómica via helper mode
func (s *Service) InstallAppUpdate(installerPath string) error {
	if s.app == nil || s.app.Updater == nil {
		return fmt.Errorf("updater não inicializado")
	}
	return s.app.Updater.Restart(context.Background())
}

// showMainWindow abre a janela principal e fecha a janela do updater
func (s *Service) showMainWindow() {
	s.mu.Lock()
	mainWin := s.window
	updWin := s.updaterWindow
	s.updaterWindow = nil
	s.mu.Unlock()

	if updWin != nil {
		updWin.Close()
	}
	if mainWin != nil {
		mainWin.SetSize(1024, 768)
		mainWin.Center()
		mainWin.Show()
		mainWin.Focus()
	}
}

// StartPreLaunchUpdateCheck verifica atualizações antes de abrir a janela principal.
// Usa uma janela dedicada (updaterWindow) tipo Discord para mostrar o progresso,
// sem diálogos nativos. O frontend controla a UX via eventos Wails.
func (s *Service) StartPreLaunchUpdateCheck(apiURL string) {
	if apiURL == "" {
		apiURL = "https://vaivarrer.jauzin23.com"
	}
	s.apiURL = apiURL

	go func() {
		// Pausa mínima para estabilização das janelas
		time.Sleep(150 * time.Millisecond)

		s.mu.Lock()
		app := s.app
		updWin := s.updaterWindow
		s.mu.Unlock()

		// Se não há janela do updater ou app, abrir diretamente a janela principal
		if app == nil || updWin == nil {
			s.showMainWindow()
			return
		}

		// Mostrar a janela do updater pequena e centrada
		updWin.Center()
		updWin.Show()
		updWin.Focus()

		// Sinalizar ao frontend que estamos a verificar
		app.Event.Emit("app:updater:checking", nil)

		// Verificar se há atualização disponível
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()

		var rel *updater.Release
		if app.Updater != nil {
			var err error
			rel, err = app.Updater.Check(ctx)
			if err != nil {
				// Erro a verificar — abrir app normalmente
				app.Event.Emit("app:updater:no-update", nil)
				time.Sleep(300 * time.Millisecond)
				s.showMainWindow()
				return
			}
		}

		if rel == nil {
			// Sem atualização — fechar updater e abrir app
			app.Event.Emit("app:updater:no-update", nil)
			time.Sleep(300 * time.Millisecond)
			s.showMainWindow()
			return
		}

		// Há atualização: notificar o frontend com a versão disponível
		app.Event.Emit("app:updater:available", map[string]any{
			"version":  rel.Version,
			"current":  s.GetAppVersion(),
		})

		// Canal para receber decisão do utilizador via eventos do frontend
		accepted := make(chan bool, 1)

		cancelAccept := app.Event.On("user:accept-update", func(event *application.CustomEvent) {
			select {
			case accepted <- true:
			default:
			}
		})
		cancelReject := app.Event.On("user:reject-update", func(event *application.CustomEvent) {
			select {
			case accepted <- false:
			default:
			}
		})
		defer cancelAccept()
		defer cancelReject()

		// Aguardar decisão do utilizador (máximo 5 minutos)
		var userAccepted bool
		select {
		case userAccepted = <-accepted:
		case <-time.After(5 * time.Minute):
			// Timeout — abrir app normalmente
			s.showMainWindow()
			return
		}

		if !userAccepted {
			// Utilizador rejeitou — abrir app normalmente
			s.showMainWindow()
			return
		}

		// Utilizador aceitou: iniciar download com progresso
		app.Event.Emit("app:update:started", map[string]any{
			"version": rel.Version,
		})

		// Subscrever eventos de progresso do Wails updater
		cancelProg := app.Event.On(updater.EventDownloadProgress, func(event *application.CustomEvent) {
			if prog, ok := event.Data.(updater.Progress); ok {
				pct := 0
				if prog.Total > 0 {
					pct = int(float64(prog.Written) / float64(prog.Total) * 100)
				}
				app.Event.Emit("app:update:progress", map[string]any{
					"progress":   pct,
					"downloaded": prog.Written,
					"total":      prog.Total,
					"version":    rel.Version,
				})
			}
		})
		defer cancelProg()

		dlCtx, dlCancel := context.WithTimeout(context.Background(), 10*time.Minute)
		defer dlCancel()

		if err := app.Updater.DownloadAndInstall(dlCtx); err != nil {
			app.Event.Emit("app:update:error", fmt.Sprintf("Falha ao transferir: %v", err))
			time.Sleep(4 * time.Second)
			s.showMainWindow()
			return
		}

		app.Event.Emit("app:update:installing", map[string]any{
			"version": rel.Version,
		})

		time.Sleep(600 * time.Millisecond)

		// Substituição binária e reinício
		_ = app.Updater.Restart(context.Background())
	}()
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
