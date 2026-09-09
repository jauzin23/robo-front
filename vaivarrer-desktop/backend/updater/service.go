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
		return nil, fmt.Errorf("servidor de atualizações indisponível (HTTP %d)", resp.StatusCode)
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
		OnProgress: func(progress int, downloaded int64, total int64) {
			if s.ctx != nil {
				runtime.EventsEmit(s.ctx, "app:update:progress", map[string]any{
					"progress":   progress,
					"downloaded": downloaded,
					"total":      total,
					"version":    info.Version,
				})
			}
		},
	}

	if _, err := io.Copy(f, io.TeeReader(resp.Body, wc)); err != nil {
		return "", fmt.Errorf("falha durante download: %v", err)
	}

	return destPath, nil
}

// InstallAppUpdate executa o instalador em segundo plano com elevação e encerra o Wails de imediato.
func (s *Service) InstallAppUpdate(installerPath string) error {
	if _, err := os.Stat(installerPath); err != nil {
		return fmt.Errorf("instalador não encontrado em: %s", installerPath)
	}

	// 1. Tentar execução com elevação UAC via ShellExecute (runas)
	if err := launchInstaller(installerPath); err != nil {
		// Fallback para execução direta via exec.Command
		cmd := exec.Command(installerPath, "/SILENT", "/CLOSEAPPLICATIONS", "/RESTARTAPPLICATIONS")
		cmd.SysProcAttr = &syscall.SysProcAttr{
			CreationFlags: syscall.CREATE_NEW_PROCESS_GROUP,
		}
		if errFb := cmd.Start(); errFb != nil {
			return fmt.Errorf("falha ao executar instalador: %v (ShellExecute: %w)", errFb, err)
		}
	}

	// Encerrar a aplicação imediatamente (150ms) após iniciar o instalador para libertar
	// todos os handles de vaivarrer.exe, permitindo que o Inno Setup substitua o ficheiro no disco sem erros.
	go func() {
		time.Sleep(150 * time.Millisecond)
		os.Exit(0)
	}()

	return nil
}

// StartPreLaunchUpdateCheck verifica atualizações antes de abrir a janela principal.
// Se não houver atualização ou se o utilizador recusar, a janela principal (1024x768) é exibida.
// Se aceitar, a janela é redimensionada para 440x230 (mini-janela frameless), é exibida e o download começa.
func (s *Service) StartPreLaunchUpdateCheck(apiURL string) {
	if apiURL == "" {
		apiURL = "https://vaivarrer.jauzin23.com"
	}

	go func() {
		// Pequena pausa para garantir que o contexto Wails esteja pronto
		time.Sleep(200 * time.Millisecond)

		showMainWindow := func() {
			if s.ctx != nil {
				runtime.WindowSetSize(s.ctx, 1024, 768)
				runtime.WindowCenter(s.ctx)
				runtime.WindowShow(s.ctx)
			}
		}

		info, err := s.CheckForAppUpdate(apiURL, "", s.GetAppVersion())
		if err != nil || info == nil || info.Version == "" {
			showMainWindow()
			return
		}

		// Se a versão remota não for mais recente, abrir a janela principal
		if !isNewerVersion(info.Version, s.GetAppVersion()) {
			showMainWindow()
			return
		}

		// Confirmar se existe instalador .exe nos assets
		hasExe := false
		for _, a := range info.Assets {
			if strings.HasSuffix(strings.ToLower(a.Name), ".exe") {
				hasExe = true
				break
			}
		}
		if !hasExe {
			showMainWindow()
			return
		}

		if s.ctx == nil {
			showMainWindow()
			return
		}

		// Diálogo nativo do Windows ANTES de exibir a janela principal
		escolha, err := runtime.MessageDialog(s.ctx, runtime.MessageDialogOptions{
			Type:          runtime.QuestionDialog,
			Title:         "Atualização do VaiVarrer",
			Message:       fmt.Sprintf("Foi detetada uma nova versão da aplicação (%s).\n\nA tua versão atual é a %s.\n\nDesejas atualizar a aplicação agora?", info.Version, s.GetAppVersion()),
			Buttons:       []string{"Atualizar Agora", "Mais Tarde"},
			DefaultButton: "Atualizar Agora",
			CancelButton:  "Mais Tarde",
		})
		if err != nil || escolha != "Atualizar Agora" {
			showMainWindow()
			return
		}

		// O utilizador aceitou atualizar:
		// Redimensionar para mini-janela (440x230), centralizar e emitir evento antes de mostrar
		runtime.WindowSetSize(s.ctx, 440, 230)
		runtime.WindowCenter(s.ctx)
		runtime.EventsEmit(s.ctx, "app:updater:active", map[string]any{
			"version": info.Version,
		})
		runtime.WindowShow(s.ctx)

		runtime.EventsEmit(s.ctx, "app:update:started", map[string]any{
			"version": info.Version,
		})

		destPath, err := s.DownloadAppUpdate(apiURL, "", info)
		if err != nil {
			runtime.EventsEmit(s.ctx, "app:update:error", err.Error())
			time.Sleep(3 * time.Second)
			showMainWindow()
			return
		}

		runtime.EventsEmit(s.ctx, "app:update:installing", map[string]any{
			"version": info.Version,
		})

		_ = s.InstallAppUpdate(destPath)
	}()
}

// StartAutoUpdateCheck mantém compatibilidade chamando o fluxo pré-arranque
func (s *Service) StartAutoUpdateCheck(apiURL string) {
	s.StartPreLaunchUpdateCheck(apiURL)
}

// isNewerVersion compara semanticamente duas versões (ex: "v0.1.2" e "v0.1.1").
func isNewerVersion(remote, local string) bool {
	remote = strings.TrimPrefix(strings.TrimSpace(remote), "v")
	local = strings.TrimPrefix(strings.TrimSpace(local), "v")
	if remote == "" || remote == local {
		return false
	}

	rParts := strings.Split(remote, ".")
	lParts := strings.Split(local, ".")
	maxLen := len(rParts)
	if len(lParts) > maxLen {
		maxLen = len(lParts)
	}

	for i := 0; i < maxLen; i++ {
		var rNum, lNum int
		if i < len(rParts) {
			_, _ = fmt.Sscanf(rParts[i], "%d", &rNum)
		}
		if i < len(lParts) {
			_, _ = fmt.Sscanf(lParts[i], "%d", &lNum)
		}
		if rNum > lNum {
			return true
		}
		if rNum < lNum {
			return false
		}
	}
	return false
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
	OnProgress func(progress int, downloaded int64, total int64)
}

func (wc *writeCounter) Write(p []byte) (int, error) {
	n := len(p)
	wc.Downloaded += int64(n)
	if wc.Total > 0 {
		pct := int(float64(wc.Downloaded) / float64(wc.Total) * 100)
		wc.OnProgress(pct, wc.Downloaded, wc.Total)
	}
	return n, nil
}

var _ = bytes.NewReader
