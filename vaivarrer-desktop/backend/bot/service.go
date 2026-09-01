package bot

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"sync"
	"syscall"
	"time"

	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/paths"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type Service struct {
	ctx    context.Context
	config *config.Service

	mu  sync.Mutex
	cmd *exec.Cmd

	OnExit func()
}

func New(cfg *config.Service) *Service {
	return &Service{config: cfg}
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

// Start lança o bot Python universal de forma 100% segura.
//
// Fluxo:
//  1. Pede à API o payload encriptado do modelo (chave one-time por execução).
//  2. Lança o executável Python nativo SEM argumentos sensíveis na linha de comandos (proteção contra Process Inspection).
//  3. Envia o payload encriptado e as credenciais de sessão via stdin (pipe privado do SO).
//  4. Faz streaming de stdout/stderr para o frontend via Wails events.
func (s *Service) Start(licenseKey, apiURL, accessToken string) error {
	if s.ctx == nil {
		return fmt.Errorf("app não pronto")
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cmd != nil {
		return fmt.Errorf("bot já está a correr")
	}

	cfg := s.config.GetConfig()
	if cfg.SelectedServerId == "" {
		return fmt.Errorf("seleciona um servidor primeiro")
	}

	serverId := cfg.SelectedServerId

	// 1. Pedir payload encriptado ao backend (modelo .pt encriptado com chave one-time)
	modelPayload, err := s.fetchModelPayload(apiURL, accessToken, serverId)
	if err != nil {
		return fmt.Errorf("falha ao obter modelo: %v", err)
	}

	// Anexar metadados de sessão ao payload stdin privado
	modelPayload["api_url"] = apiURL
	modelPayload["access_token"] = accessToken
	modelPayload["license_key"] = licenseKey
	modelPayload["server_id"] = serverId

	// 2. Localizar executável do bot (universal)
	botExe := paths.BotExecutablePath()
	if _, err := os.Stat(botExe); err != nil {
		return fmt.Errorf("executável do bot não encontrado em %s", botExe)
	}

	// 3. Lançar o subprocess sem expor credenciais na CLI
	cmd := exec.Command(botExe)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}

	stdin, err := cmd.StdinPipe()
	if err != nil {
		return fmt.Errorf("falha ao criar stdin pipe: %v", err)
	}

	stdout, _ := cmd.StdoutPipe()
	stderr, _ := cmd.StderrPipe()

	if err := cmd.Start(); err != nil {
		return fmt.Errorf("falha ao iniciar bot: %v", err)
	}

	s.cmd = cmd
	runtime.EventsEmit(s.ctx, "bot:log", "[INFO] Bot iniciado.")

	// 4. Enviar payload encriptado e metadados via stdin (100% privado)
	go func() {
		defer stdin.Close()
		if err := json.NewEncoder(stdin).Encode(modelPayload); err != nil {
			runtime.EventsEmit(s.ctx, "bot:error", fmt.Sprintf("[ERRO] Falha ao enviar payload via stdin: %v", err))
		}
	}()

	// 5. Streaming de logs para o frontend
	go s.stream("bot:log", stdout)
	go s.stream("bot:error", stderr)

	// 6. Goroutine para capturar o término do processo e código de saída
	go func() {
		err := cmd.Wait()

		s.mu.Lock()
		s.cmd = nil
		onExit := s.OnExit
		s.mu.Unlock()

		if onExit != nil {
			onExit()
		}

		if err != nil {
			exitCode := 1
			if exitErr, ok := err.(*exec.ExitError); ok {
				exitCode = exitErr.ExitCode()
			}
			runtime.EventsEmit(s.ctx, "bot:exit", map[string]any{
				"ok":    false,
				"error": err.Error(),
				"code":  exitCode,
			})
			return
		}
		runtime.EventsEmit(s.ctx, "bot:exit", map[string]any{"ok": true, "code": 0})
	}()

	return nil
}

// fetchModelPayload chama POST /models/:serverId/session-payload na API.
func (s *Service) fetchModelPayload(apiURL, accessToken, serverId string) (map[string]any, error) {
	endpoint := fmt.Sprintf("%s/models/%s/session-payload", apiURL, serverId)

	client := &http.Client{Timeout: 60 * time.Second}
	req, err := http.NewRequest("POST", endpoint, bytes.NewReader([]byte("{}")))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("falha ao contactar API: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("API devolveu status %d: %s", resp.StatusCode, string(body))
	}

	var payload map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, fmt.Errorf("resposta inválida da API: %v", err)
	}

	return payload, nil
}

func (s *Service) Stop() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cmd == nil || s.cmd.Process == nil {
		return nil
	}
	runtime.EventsEmit(s.ctx, "bot:log", "[INFO] A parar bot…")
	err := s.cmd.Process.Kill()
	s.cmd = nil
	return err
}

func (s *Service) IsRunning() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.cmd != nil
}

func (s *Service) stream(event string, r io.ReadCloser) {
	if r == nil || s.ctx == nil {
		return
	}
	defer r.Close()
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		runtime.EventsEmit(s.ctx, event, sc.Text())
	}
}
