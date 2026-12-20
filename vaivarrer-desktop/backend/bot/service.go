package bot

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/hwid"
	"vaivarrer-desktop/backend/paths"

	"github.com/wailsapp/wails/v3/pkg/application"
)

var (
	botHTTPTransport = &http.Transport{
		MaxIdleConns:        100,
		MaxIdleConnsPerHost: 20,
		IdleConnTimeout:     90 * time.Second,
	}
	botHTTPClient = &http.Client{
		Timeout:   180 * time.Second,
		Transport: botHTTPTransport,
	}
	fastHTTPClient = &http.Client{
		Timeout:   5 * time.Second,
		Transport: botHTTPTransport,
	}
	sseHTTPClient = &http.Client{
		Timeout:   0,
		Transport: botHTTPTransport,
	}
)

type Service struct {
	ctx    context.Context
	config *config.Service

	mu              sync.Mutex
	cmd             *exec.Cmd
	jobObject       *JobObject
	stdin           io.WriteCloser
	stdinMu         sync.Mutex
	stoppingByUser   bool
	stoppedByUserKey bool
	stoppedByAdmin   bool
	adminStopReason  string
	commandStopChan chan struct{}

	sessionId   string
	apiURL      string
	accessToken string
	targetHwnd  uintptr

	screenshotInFlight atomic.Bool
	sseIdleTimeout     time.Duration
	captureFunc        func(hwnd uintptr, maxWidth int, quality int) (string, int, int, error)

	logMu        sync.Mutex
	stderrLines  []string
	combinedLogs []string

	OnExit             func()
	OnFatalError       func()
	RefreshAccessToken func() (string, error)
}

func New(cfg *config.Service) *Service {
	return &Service{config: cfg}
}

func (s *Service) ServiceStartup(ctx context.Context, options application.ServiceOptions) error {
	s.ctx = ctx
	return nil
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

func (s *Service) emit(name string, data ...any) {
	if app := application.Get(); app != nil {
		app.Event.Emit(name, data...)
	}
}

// botLockPath returns the path to the bot PID lock file.
func botLockPath() string {
	return filepath.Join(paths.AppHomeDir(), "bot.lock")
}

// writeBotLock records the running bot's PID so orphan detection works across restarts.
func writeBotLock(pid int) {
	_ = os.WriteFile(botLockPath(), []byte(strconv.Itoa(pid)), 0600)
}

// clearBotLock removes the PID lock file after the bot exits cleanly.
func clearBotLock() {
	_ = os.Remove(botLockPath())
}

// killStaleBot reads the lock file and kills any surviving orphan bot process.
// Silent on all errors — a stale or missing lock is never a hard failure.
func killStaleBot() {
	data, err := os.ReadFile(botLockPath())
	if err != nil {
		return
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(data)))
	if err != nil || pid <= 0 {
		clearBotLock()
		return
	}

	killCmd := exec.Command("taskkill", "/F", "/T", "/PID", strconv.Itoa(pid))
	killCmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: 0x08000000,
	}
	_ = killCmd.Run()

	// Wait up to 2s for the process tree to die before the nuclear fallback.
	deadline := time.Now().Add(2 * time.Second)
	proc, _ := os.FindProcess(pid)
	if proc != nil {
		for time.Now().Before(deadline) {
			if err := proc.Signal(syscall.Signal(0)); err != nil {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
	}

	forceTerminatePID(pid)
	clearBotLock()
}

// Start launches the bot. Kept for backwards compatibility; delegates to StartWithSessionAndWindow.
func (s *Service) Start(licenseKey, apiURL, accessToken string) error {
	return s.StartWithSessionAndWindow(licenseKey, apiURL, accessToken, "", 0)
}

func (s *Service) StartWithWindow(licenseKey, apiURL, accessToken string, targetHwnd uintptr) error {
	return s.StartWithSessionAndWindow(licenseKey, apiURL, accessToken, "", targetHwnd)
}

func (s *Service) StartWithSessionAndWindow(licenseKey, apiURL, accessToken, sessionId string, targetHwnd uintptr) error {
	if s.ctx == nil {
		return fmt.Errorf("app não pronto")
	}

	s.mu.Lock()
	if s.cmd != nil {
		s.mu.Unlock()
		return fmt.Errorf("bot já está a correr")
	}
	s.stoppingByUser = false
	s.stoppedByUserKey = false
	s.stoppedByAdmin = false
	s.adminStopReason = ""
	s.sessionId = sessionId
	s.apiURL = apiURL
	s.accessToken = accessToken
	s.targetHwnd = targetHwnd
	stopChan := make(chan struct{})
	s.commandStopChan = stopChan
	s.mu.Unlock()

	s.logMu.Lock()
	s.stderrLines = make([]string, 0, 120)
	s.combinedLogs = make([]string, 0, 250)
	s.logMu.Unlock()

	cfg := s.config.GetConfig()
	if cfg.SelectedServerId == "" {
		return fmt.Errorf("seleciona um servidor primeiro")
	}

	serverId := cfg.SelectedServerId

	curHwid := hwid.GetHWID()
	if curHwid == "" || curHwid == "desktop-unknown" {
		return fmt.Errorf("identificador único do dispositivo (HWID) indisponível")
	}

	s.emit("bot:log", "[LOADING] A validar identidade do dispositivo...")

	// Kill any orphan bot from a previous crashed session before fetching the model.
	killStaleBot()

	var (
		modelPayload map[string]any
		modelErr     error
		botExe       string
		exeErr       error
		wgPre        sync.WaitGroup
	)
	wgPre.Add(2)
	go func() {
		defer wgPre.Done()
		s.emit("bot:log", "[LOADING] A descarregar modelo encriptado do servidor...")
		modelPayload, modelErr = s.fetchModelPayload(apiURL, accessToken, serverId, curHwid)
	}()
	go func() {
		defer wgPre.Done()
		botExe, exeErr = s.ensureExecutable()
	}()
	wgPre.Wait()

	if modelErr != nil {
		s.reportCrashToAPI(1, "Falha ao obter modelo encriptado da API", modelErr.Error(), sessionId, apiURL, accessToken)
		s.closeSessionAPI(sessionId, apiURL, accessToken)
		return fmt.Errorf("falha ao obter modelo: %v", modelErr)
	}

	if exeErr != nil {
		s.reportCrashToAPI(1, "Executável do motor de automação não encontrado", exeErr.Error(), sessionId, apiURL, accessToken)
		s.closeSessionAPI(sessionId, apiURL, accessToken)
		return fmt.Errorf("executável do bot não encontrado: %w", exeErr)
	}

	modelPayload["api_url"] = apiURL
	modelPayload["access_token"] = accessToken
	modelPayload["license_key"] = licenseKey
	modelPayload["server_id"] = serverId
	modelPayload["hwid"] = curHwid
	if sessionId != "" {
		modelPayload["session_id"] = sessionId
	}
	if targetHwnd != 0 {
		modelPayload["target_hwnd"] = targetHwnd
	}
	modelPayload["user_settings"] = s.config.GetSettings()

	s.emit("bot:log", "[LOADING] A iniciar processo do motor de automação...")

	cmd := exec.Command(botExe)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: 0x08000000, // CREATE_NO_WINDOW
	}

	stdin, err := cmd.StdinPipe()
	if err != nil {
		s.reportCrashToAPI(1, "Falha ao criar stdin pipe", err.Error(), sessionId, apiURL, accessToken)
		s.closeSessionAPI(sessionId, apiURL, accessToken)
		return fmt.Errorf("falha ao criar stdin pipe: %v", err)
	}

	stdout, _ := cmd.StdoutPipe()
	stderr, _ := cmd.StderrPipe()

	if err := cmd.Start(); err != nil {
		s.reportCrashToAPI(1, "Falha ao iniciar processo do bot", err.Error(), sessionId, apiURL, accessToken)
		s.closeSessionAPI(sessionId, apiURL, accessToken)
		return fmt.Errorf("falha ao iniciar bot: %v", err)
	}

	// Record PID immediately so a crash/force-quit leaves a recoverable lock.
	if cmd.Process != nil {
		writeBotLock(cmd.Process.Pid)
	}

	s.mu.Lock()
	s.cmd = cmd
	if s.jobObject == nil {
		if job, err := CreateJob(); err == nil {
			s.jobObject = job
		}
	}
	if s.jobObject != nil && cmd.Process != nil {
		_ = s.jobObject.AssignPid(cmd.Process.Pid)
	}
	s.mu.Unlock()

	s.stdinMu.Lock()
	s.stdin = stdin
	s.stdinMu.Unlock()

	if sessionId != "" && apiURL != "" && accessToken != "" {
		go s.listenSessionCommands(sessionId, apiURL, accessToken, stopChan)
	}

	s.emit("bot:log", "[LOADING] Processo do motor iniciado. A carregar componentes...")

	go func() {
		s.stdinMu.Lock()
		err := json.NewEncoder(stdin).Encode(modelPayload)
		s.stdinMu.Unlock()
		if err != nil {
			s.emit("bot:error", fmt.Sprintf("[ERRO] Falha ao enviar payload via stdin: %v", err))
		}
	}()

	var streamWg sync.WaitGroup
	streamWg.Add(2)
	go func() {
		defer streamWg.Done()
		s.streamWithBuffer("bot:log", stdout, false)
	}()
	go func() {
		defer streamWg.Done()
		s.streamWithBuffer("bot:error", stderr, true)
	}()

	go func() {
		defer ReleaseHeldKeys()
		err := cmd.Wait()
		ReleaseHeldKeys()
		clearBotLock()

		streamWg.Wait()

		s.stdinMu.Lock()
		if s.stdin != nil {
			_ = s.stdin.Close()
			s.stdin = nil
		}
		s.stdinMu.Unlock()

		s.mu.Lock()
		s.cmd = nil
		if s.commandStopChan != nil {
			close(s.commandStopChan)
			s.commandStopChan = nil
		}
		wasStoppedByAdmin := s.stoppedByAdmin
		adminReason := s.adminStopReason
		wasStoppedByUser := s.stoppingByUser || s.stoppedByUserKey
		wasStoppedByUserKey := s.stoppedByUserKey
		s.stoppingByUser = false
		s.stoppedByUserKey = false
		s.stoppedByAdmin = false
		s.adminStopReason = ""
		s.targetHwnd = 0
		onExit := s.OnExit
		curSessionId := s.sessionId
		curApiURL := s.apiURL
		curAccessToken := s.accessToken
		s.mu.Unlock()

		s.logMu.Lock()
		stderrCopy := make([]string, len(s.stderrLines))
		copy(stderrCopy, s.stderrLines)
		logsCopy := make([]string, len(s.combinedLogs))
		copy(logsCopy, s.combinedLogs)
		s.logMu.Unlock()
		stderrTail := strings.Join(stderrCopy, "\n")
		logsTail := strings.Join(logsCopy, "\n")

		if wasStoppedByAdmin {
			reason := adminReason
			if reason == "" {
				reason = "Sessão interrompida remotamente pelo Administrador."
			}
			if onExit != nil {
				onExit()
			}
			s.emit("bot:exit", map[string]any{
				"ok":               false,
				"code":             0,
				"stopped_by_admin": true,
				"reason":           reason,
				"error":            reason,
			})
			return
		}

		isUserKeyStop := wasStoppedByUserKey ||
			strings.Contains(logsTail, "STOPPED_BY_USER_KEY") ||
			strings.Contains(logsTail, "premida no jogo - a encerrar bot") ||
			strings.Contains(logsTail, "Agente terminado e todas as teclas libertadas") ||
			strings.Contains(logsTail, "USER_KEY_") ||
			strings.Contains(logsTail, "STOPPED_CLEANLY") ||
			strings.Contains(stderrTail, "STOPPED_BY_USER_KEY") ||
			strings.Contains(stderrTail, "USER_KEY_")

		if wasStoppedByUser || isUserKeyStop {
			stopType := "USER_STOP_BUTTON"
			if isUserKeyStop {
				stopType = "USER_KEY_STOP"
			}
			go s.reportStopToAPI(stopType, curSessionId, curApiURL, curAccessToken)
			go s.closeSessionAPI(curSessionId, curApiURL, curAccessToken)
			if onExit != nil {
				onExit()
			}
			s.emit("bot:exit", map[string]any{
				"ok":              true,
				"code":            0,
				"stopped_by_user": true,
			})
			return
		}

		if err != nil {
			exitCode := 1
			if exitErr, ok := err.(*exec.ExitError); ok {
				exitCode = exitErr.ExitCode()
			}

			s.logMu.Lock()
			stderrCopy := make([]string, len(s.stderrLines))
			copy(stderrCopy, s.stderrLines)
			s.logMu.Unlock()
			stderrTail := strings.Join(stderrCopy, "\n")

			// Se o encerramento foi forçado por paragem administrativa (detetada no log/stderr)
			if strings.Contains(stderrTail, "[ADMIN_STOP]") || strings.Contains(stderrTail, "remotamente pelo Administrador") {
				if onExit != nil {
					onExit()
				}
				s.emit("bot:exit", map[string]any{
					"ok":               false,
					"code":             0,
					"stopped_by_admin": true,
					"reason":           "Sessão interrompida remotamente pelo Administrador.",
					"error":            "Sessão interrompida remotamente pelo Administrador.",
				})
				return
			}

			friendlyMsg := humanReadableBotError(exitCode, stderrTail, err.Error())

			go s.reportCrashToAPI(exitCode, friendlyMsg, stderrTail, curSessionId, curApiURL, curAccessToken)
			go s.closeSessionAPI(curSessionId, curApiURL, curAccessToken)

			s.mu.Lock()
			onFatal := s.OnFatalError
			s.mu.Unlock()
			if onFatal != nil {
				onFatal()
			}

			if onExit != nil {
				onExit()
			}

			s.emit("bot:exit", map[string]any{
				"ok":          false,
				"error":       friendlyMsg,
				"raw_error":   err.Error(),
				"code":        exitCode,
				"stderr_tail": stderrTail,
			})
			return
		}

		go s.closeSessionAPI(curSessionId, curApiURL, curAccessToken)
		if onExit != nil {
			onExit()
		}
		s.emit("bot:exit", map[string]any{
			"ok":              true,
			"code":            0,
			"stopped_by_user": true,
		})
	}()

	return nil
}

// fetchModelPayload calls POST /models/:serverId/session-payload with the validated HWID.
func (s *Service) fetchModelPayload(apiURL, accessToken, serverId, hwid string) (map[string]any, error) {
	endpoint := fmt.Sprintf("%s/models/%s/session-payload", apiURL, serverId)

	bodyPayload := map[string]string{"hwid": hwid}
	bodyBytes, err := json.Marshal(bodyPayload)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequest("POST", endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := botHTTPClient.Do(req)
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

// Stop signals the bot to terminate and waits up to 3s for confirmation.
// If the process survives, it falls back to TerminateProcess via Win32.
func (s *Service) Stop() error {
	s.mu.Lock()
	if s.commandStopChan != nil {
		close(s.commandStopChan)
		s.commandStopChan = nil
	}
	if s.cmd == nil || s.cmd.Process == nil {
		s.mu.Unlock()
		clearBotLock()
		return nil
	}
	s.stoppingByUser = true
	cmd := s.cmd
	pid := cmd.Process.Pid
	s.mu.Unlock()

	s.stdinMu.Lock()
	if s.stdin != nil {
		_ = s.stdin.Close()
		s.stdin = nil
	}
	s.stdinMu.Unlock()

	s.emit("bot:log", "[INFO] A parar bot…")
	ReleaseHeldKeys()

	if pid > 0 {
		killCmd := exec.Command("taskkill", "/F", "/T", "/PID", strconv.Itoa(pid))
		killCmd.SysProcAttr = &syscall.SysProcAttr{
			HideWindow:    true,
			CreationFlags: 0x08000000,
		}
		_ = killCmd.Run()
	}

	_ = cmd.Process.Kill()

	// Wait for the process tree to fully exit.
	done := make(chan struct{}, 1)
	go func() {
		// cmd.Wait is called by the exit goroutine; we just poll Process.Signal(0).
		proc, err := os.FindProcess(pid)
		if err != nil || proc == nil {
			done <- struct{}{}
			return
		}
		for {
			if err := proc.Signal(syscall.Signal(0)); err != nil {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
		done <- struct{}{}
	}()

	select {
	case <-done:
	case <-time.After(3 * time.Second):
		// Nuclear fallback — direct Win32 TerminateProcess.
		if pid > 0 {
			forceTerminatePID(pid)
		}
	}

	ReleaseHeldKeys()
	clearBotLock()
	return nil
}

// StopByAdmin encerra a execução do bot imediatamente por ordem remota administrativa.
// Liberta teclas do Windows/FiveM e sinaliza o encerramento sem marcar como falha de licença.
func (s *Service) StopByAdmin(reason string) error {
	s.mu.Lock()
	if s.commandStopChan != nil {
		close(s.commandStopChan)
		s.commandStopChan = nil
	}
	if s.cmd == nil || s.cmd.Process == nil {
		s.mu.Unlock()
		clearBotLock()
		return nil
	}
	s.stoppedByAdmin = true
	s.adminStopReason = reason
	cmd := s.cmd
	pid := cmd.Process.Pid
	s.mu.Unlock()

	s.emit("bot:log", "[AVISO] Ordem administrativa recebida: a parar motor de automação...")
	ReleaseHeldKeys()

	if pid > 0 {
		killCmd := exec.Command("taskkill", "/F", "/T", "/PID", strconv.Itoa(pid))
		killCmd.SysProcAttr = &syscall.SysProcAttr{
			HideWindow:    true,
			CreationFlags: 0x08000000,
		}
		_ = killCmd.Run()
	}

	_ = cmd.Process.Kill()

	done := make(chan struct{}, 1)
	go func() {
		proc, err := os.FindProcess(pid)
		if err != nil || proc == nil {
			done <- struct{}{}
			return
		}
		for {
			if err := proc.Signal(syscall.Signal(0)); err != nil {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
		done <- struct{}{}
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		if pid > 0 {
			forceTerminatePID(pid)
		}
	}

	ReleaseHeldKeys()
	clearBotLock()
	return nil
}

const (
	defaultSSEIdleTimeout    = 45 * time.Second
	screenshotRequestTimeout = 20 * time.Second
	screenshotMaxWidth       = 1280
	screenshotJPEGQuality    = 65
)

func (s *Service) getAccessToken(fallback string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.accessToken != "" {
		return s.accessToken
	}
	return fallback
}

func (s *Service) getTargetHwnd() uintptr {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.targetHwnd
}

func (s *Service) refreshAccessToken() (string, error) {
	s.mu.Lock()
	refresher := s.RefreshAccessToken
	s.mu.Unlock()
	if refresher == nil {
		return "", fmt.Errorf("renovação de sessão indisponível")
	}
	newToken, err := refresher()
	if err != nil {
		return "", err
	}
	if newToken == "" {
		return "", fmt.Errorf("novo token vazio")
	}
	s.mu.Lock()
	s.accessToken = newToken
	s.mu.Unlock()
	return newToken, nil
}

// listenSessionCommands mantém uma ligação HTTP streaming (SSE) com a API para receber
// comandos instantâneos (< 100ms), como ordem de paragem pelo administrador ou captura de ecrã.
func (s *Service) listenSessionCommands(sessionId, apiURL, accessToken string, stopChan chan struct{}) {
	if sessionId == "" || apiURL == "" || accessToken == "" {
		return
	}
	endpoint := fmt.Sprintf("%s/cliente/sessoes/%s/commands", strings.TrimRight(apiURL, "/"), sessionId)
	idleTimeout := s.sseIdleTimeout
	if idleTimeout <= 0 {
		idleTimeout = defaultSSEIdleTimeout
	}

	for {
		select {
		case <-stopChan:
			return
		default:
		}

		token := s.getAccessToken(accessToken)
		ctx, cancel := context.WithCancel(context.Background())

		req, err := http.NewRequestWithContext(ctx, "GET", endpoint, nil)
		if err != nil {
			cancel()
			return
		}
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Accept", "text/event-stream")
		req.Header.Set("User-Agent", "VaiVarrerSupervisor/2.0")

		go func() {
			select {
			case <-stopChan:
				cancel()
			case <-ctx.Done():
			}
		}()

		resp, err := sseHTTPClient.Do(req)
		if err != nil {
			cancel()
			select {
			case <-stopChan:
				return
			case <-time.After(2 * time.Second):
				continue
			}
		}

		if resp.StatusCode == http.StatusUnauthorized {
			_ = resp.Body.Close()
			cancel()
			if newToken, refreshErr := s.refreshAccessToken(); refreshErr == nil && newToken != "" {
				s.emit("bot:log", "[SSE] Token de acesso renovado automaticamente; a reconectar canal de comandos...")
				select {
				case <-stopChan:
					return
				case <-time.After(200 * time.Millisecond):
					continue
				}
			} else {
				s.emit("bot:error", fmt.Sprintf("[SSE] Sessão expirada e falha ao renovar token: %v", refreshErr))
				select {
				case <-stopChan:
					return
				case <-time.After(5 * time.Second):
					continue
				}
			}
		}

		if resp.StatusCode != http.StatusOK {
			_ = resp.Body.Close()
			cancel()
			select {
			case <-stopChan:
				return
			case <-time.After(3 * time.Second):
				continue
			}
		}

		// Watchdog de silêncio: a API envia PING a cada 15s; se nada chegar em 45s (3 pings),
		// força o fecho do stream para reconectar imediatamente.
		activityCh := make(chan struct{}, 1)
		watchdogDone := make(chan struct{})
		go func(body io.Closer) {
			defer close(watchdogDone)
			timer := time.NewTimer(idleTimeout)
			defer timer.Stop()
			for {
				select {
				case <-activityCh:
					if !timer.Stop() {
						select {
						case <-timer.C:
						default:
						}
					}
					timer.Reset(idleTimeout)
				case <-timer.C:
					cancel()
					_ = body.Close()
					return
				case <-ctx.Done():
					return
				}
			}
		}(resp.Body)

		reader := bufio.NewReader(resp.Body)
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				break
			}
			select {
			case activityCh <- struct{}{}:
			default:
			}
			line = strings.TrimSpace(line)
			if strings.HasPrefix(line, "data:") {
				dataPayload := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
				var cmdMap map[string]any
				if err := json.Unmarshal([]byte(dataPayload), &cmdMap); err == nil {
					cmdType, _ := cmdMap["type"].(string)
					if cmdType == "ADMIN_STOP" || cmdType == "STOP" {
						reason, _ := cmdMap["reason"].(string)
						if reason == "" {
							reason = "Sessão interrompida remotamente pelo Administrador."
						}
						executeAction, _ := cmdMap["execute_action"].(bool)
						if executeAction {
							_ = s.sendCommandToBot(map[string]any{
								"cmd":            "ADMIN_STOP",
								"reason":         reason,
								"execute_action": true,
							})
							time.Sleep(1500 * time.Millisecond)
						}
						_ = resp.Body.Close()
						cancel()
						<-watchdogDone
						_ = s.StopByAdmin(reason)
						return
					} else if cmdType == "TAKE_SCREENSHOT" {
						reqId, _ := cmdMap["requestId"].(string)
						if reqId != "" {
							s.emit("bot:screenshot-requested")
							s.emit("bot:log", "[SCREENSHOT] Ordem remota de captura recebida do painel admin")
							go s.handleTakeScreenshot(reqId, sessionId, apiURL, accessToken)
						}
					}
				}
			}
		}

		_ = resp.Body.Close()
		cancel()
		<-watchdogDone

		select {
		case <-stopChan:
			return
		case <-time.After(1 * time.Second):
		}
	}
}

func (s *Service) handleTakeScreenshot(requestId, sessionId, apiURL, fallbackToken string) {
	ctx, cancel := context.WithTimeout(context.Background(), screenshotRequestTimeout)
	defer cancel()

	if !s.screenshotInFlight.CompareAndSwap(false, true) {
		_ = s.postScreenshotPayload(ctx, sessionId, apiURL, fallbackToken, map[string]any{
			"requestId": requestId,
			"error":     "Já existe uma captura em curso",
		})
		return
	}
	defer s.screenshotInFlight.Store(false)

	start := time.Now()
	hwnd := s.getTargetHwnd()
	captureFn := s.captureFunc
	if captureFn == nil {
		captureFn = captureWindowJPEG
	}

	b64, w, h, err := captureFn(hwnd, screenshotMaxWidth, screenshotJPEGQuality)
	if err != nil {
		s.emit("bot:error", fmt.Sprintf("[SCREENSHOT] Falha na captura nativa da janela: %v", err))
		_ = s.postScreenshotPayload(ctx, sessionId, apiURL, fallbackToken, map[string]any{
			"requestId": requestId,
			"error":     err.Error(),
		})
		return
	}

	if err := s.postScreenshotPayload(ctx, sessionId, apiURL, fallbackToken, map[string]any{
		"requestId":      requestId,
		"screenshot_b64": b64,
		"width":          w,
		"height":         h,
		"source":         "go_native",
	}); err != nil {
		s.emit("bot:error", fmt.Sprintf("[SCREENSHOT] Falha ao enviar captura para a API: %v", err))
		return
	}

	s.emit("bot:log", fmt.Sprintf("[SCREENSHOT] Captura nativa enviada em %dms (%dx%d)", time.Since(start).Milliseconds(), w, h))
}

func (s *Service) postScreenshotPayload(ctx context.Context, sessionId, apiURL, fallbackToken string, payload map[string]any) error {
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	endpoint := fmt.Sprintf("%s/cliente/sessoes/%s/screenshot", strings.TrimRight(apiURL, "/"), sessionId)
	token := s.getAccessToken(fallbackToken)

	for attempt := 0; attempt < 2; attempt++ {
		req, err := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(bodyBytes))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("User-Agent", "VaiVarrerSupervisor-Screenshot/2.0")

		resp, err := botHTTPClient.Do(req)
		if err != nil {
			return err
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()

		if resp.StatusCode == http.StatusUnauthorized && attempt == 0 {
			if newToken, refreshErr := s.refreshAccessToken(); refreshErr == nil && newToken != "" {
				token = newToken
				continue
			}
		}

		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return fmt.Errorf("API devolveu status %d", resp.StatusCode)
		}
		return nil
	}
	return fmt.Errorf("falha após renovação de token")
}

func (s *Service) sendCommandToBot(cmd map[string]any) error {
	s.stdinMu.Lock()
	defer s.stdinMu.Unlock()
	if s.stdin == nil {
		return fmt.Errorf("bot stdin indisponível")
	}
	data, err := json.Marshal(cmd)
	if err != nil {
		return err
	}
	data = append(data, '\n')
	_, err = s.stdin.Write(data)
	return err
}

func (s *Service) IsRunning() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.cmd != nil
}

func (s *Service) streamWithBuffer(event string, r io.ReadCloser, isErr bool) {
	if r == nil {
		return
	}
	defer r.Close()
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		line := sc.Text()
		s.emit(event, line)

		if !isErr {
			if strings.HasPrefix(line, "[OCR] Ações restantes:") {
				var remaining int
				if _, err := fmt.Sscanf(line, "[OCR] Ações restantes: %d", &remaining); err == nil {
					s.emit("bot:ocr", map[string]any{
						"remaining": remaining,
					})
				}
			} else if strings.Contains(line, "[STATUS] PAUSED") {
				s.emit("bot:pause", map[string]any{"paused": true})
			} else if strings.Contains(line, "[STATUS] RESUMED") {
				s.emit("bot:pause", map[string]any{"paused": false})
			} else if strings.Contains(line, "[STATUS] STOPPED_BY_USER_KEY") ||
				strings.Contains(line, "premida no jogo - a encerrar bot") ||
				strings.Contains(line, "[STATUS] STOPPED_CLEANLY") {
				s.mu.Lock()
				s.stoppingByUser = true
				s.stoppedByUserKey = true
				s.mu.Unlock()
			}
		}

		s.logMu.Lock()
		tag := "[OUT]"
		if isErr {
			tag = "[ERR]"
			s.stderrLines = append(s.stderrLines, line)
			if len(s.stderrLines) > 120 {
				copy(s.stderrLines, s.stderrLines[len(s.stderrLines)-120:])
				s.stderrLines = s.stderrLines[:120]
			}
		}
		s.combinedLogs = append(s.combinedLogs, fmt.Sprintf("%s %s", tag, line))
		if len(s.combinedLogs) > 250 {
			copy(s.combinedLogs, s.combinedLogs[len(s.combinedLogs)-250:])
			s.combinedLogs = s.combinedLogs[:250]
		}
		s.logMu.Unlock()
	}
}

func humanReadableBotError(exitCode int, stderrTail, defaultErr string) string {
	if strings.Contains(stderrTail, "[ADMIN_STOP]") || strings.Contains(stderrTail, "remotamente pelo Administrador") {
		return "Sessão interrompida remotamente pelo Administrador."
	}
	if strings.Contains(stderrTail, "STOPPED_BY_USER_KEY") || strings.Contains(stderrTail, "USER_KEY_") {
		return "Sessão finalizada pelo utilizador."
	}
	if exitCode == 10 || strings.Contains(stderrTail, "[SCREEN_ERROR]") || strings.Contains(stderrTail, "Windowed=1") || strings.Contains(stderrTail, "Windowed=2") {
		return "O FiveM precisa de estar em modo 'Ecrã Inteiro' (Exclusive Fullscreen)."
	}
	if exitCode == 6 || strings.Contains(stderrTail, "[WINDOW_ERROR]") {
		return "Nenhuma janela do FiveM detetada. Inicia o jogo antes de ligar o agente."
	}
	if exitCode == 2 || strings.Contains(stderrTail, "[LICENSE_ERROR]") {
		return "A tua licença não é válida ou este computador não está autorizado."
	}
	if exitCode == 3 || strings.Contains(stderrTail, "[MODEL_ERROR]") {
		return "Falha ao carregar as configurações do servidor selecionado."
	}
	if strings.Contains(stderrTail, "ModuleNotFoundError") || strings.Contains(stderrTail, "ImportError") || strings.Contains(stderrTail, "Failed to execute script") {
		return "Ocorreu um erro ao carregar os componentes do agente. Por favor atualiza a aplicação."
	}
	for _, line := range strings.Split(stderrTail, "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "[SCREEN_ERROR]") ||
			strings.HasPrefix(trimmed, "[WINDOW_ERROR]") ||
			strings.HasPrefix(trimmed, "[LICENSE_ERROR]") ||
			strings.HasPrefix(trimmed, "[MODEL_ERROR]") {
			return trimmed
		}
	}
	return "Ocorreu uma interrupção inesperada do agente. Tenta reiniciar a sessão."
}

func (s *Service) reportCrashToAPI(exitCode int, friendlyMsg, stderrTail, sessionId, apiURL, accessToken string) {
	if apiURL == "" || sessionId == "" || accessToken == "" {
		return
	}

	s.logMu.Lock()
	logsCopy := make([]string, len(s.combinedLogs))
	copy(logsCopy, s.combinedLogs)
	s.logMu.Unlock()

	payloadData := map[string]any{
		"tipo": "BOT_CRASH",
		"meta": map[string]any{
			"exit_code":   exitCode,
			"error":       friendlyMsg,
			"stderr_tail": stderrTail,
			"logs_tail":   strings.Join(logsCopy, "\n"),
			"detected_by": "go_supervisor",
			"timestamp":   time.Now().UTC().Format(time.RFC3339),
		},
		"ts": time.Now().UTC().Format(time.RFC3339),
	}

	payloadBytes, err := json.Marshal(payloadData)
	if err != nil {
		return
	}

	endpoint := fmt.Sprintf("%s/cliente/sessoes/%s/events", strings.TrimRight(apiURL, "/"), sessionId)
	req, err := http.NewRequest("POST", endpoint, bytes.NewReader(payloadBytes))
	if err != nil {
		return
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("User-Agent", "VaiVarrerSupervisor/1.0")

	resp, err := fastHTTPClient.Do(req)
	if err == nil && resp != nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}
}

func (s *Service) reportStopToAPI(reason, sessionId, apiURL, accessToken string) {
	if apiURL == "" || sessionId == "" || accessToken == "" {
		return
	}

	s.logMu.Lock()
	logsCopy := make([]string, len(s.combinedLogs))
	copy(logsCopy, s.combinedLogs)
	s.logMu.Unlock()

	payloadData := map[string]any{
		"tipo": "BOT_STOP",
		"meta": map[string]any{
			"reason":      reason,
			"logs_tail":   strings.Join(logsCopy, "\n"),
			"detected_by": "go_supervisor",
			"timestamp":   time.Now().UTC().Format(time.RFC3339),
		},
		"ts": time.Now().UTC().Format(time.RFC3339),
	}

	payloadBytes, err := json.Marshal(payloadData)
	if err != nil {
		return
	}

	endpoint := fmt.Sprintf("%s/cliente/sessoes/%s/events", strings.TrimRight(apiURL, "/"), sessionId)
	req, err := http.NewRequest("POST", endpoint, bytes.NewReader(payloadBytes))
	if err != nil {
		return
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("User-Agent", "VaiVarrerSupervisor/1.0")

	resp, err := fastHTTPClient.Do(req)
	if err == nil && resp != nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}
}

func (s *Service) closeSessionAPI(sessionId, apiURL, accessToken string) {
	if apiURL == "" || accessToken == "" {
		return
	}

	payload := []byte("{}")
	if sessionId != "" {
		payload, _ = json.Marshal(map[string]string{"sessionId": sessionId})
	}

	endpoint := fmt.Sprintf("%s/cliente/sessoes/fechar-aberta", strings.TrimRight(apiURL, "/"))
	req, err := http.NewRequest("POST", endpoint, bytes.NewReader(payload))
	if err != nil {
		return
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("User-Agent", "VaiVarrerSupervisor/1.0")

	resp, err := fastHTTPClient.Do(req)
	if err == nil && resp != nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}
}

// ensureExecutable returns the path to the bot executable.
// External installs (Inno Setup) take priority; embedded binary is the fallback.
func (s *Service) ensureExecutable() (string, error) {
	candidate := paths.BotExecutablePath()
	if fi, err := os.Stat(candidate); err == nil && fi.Size() > 1024 {
		return candidate, nil
	}

	if len(embeddedBot) > 1024 {
		targetDir := filepath.Join(paths.AppHomeDir(), "bin")
		_ = os.MkdirAll(targetDir, 0755)
		targetPath := filepath.Join(targetDir, "vaivarrer-core.exe")

		expectedHash := sha256.Sum256(embeddedBot)

		if f, err := os.Open(targetPath); err == nil {
			h := sha256.New()
			if _, err := io.Copy(h, f); err == nil {
				f.Close()
				var diskHash [32]byte
				copy(diskHash[:], h.Sum(nil))
				if diskHash == expectedHash {
					return targetPath, nil
				}
			} else {
				f.Close()
			}
		}

		s.emit("bot:log", "[LOADING] A extrair motor de automação atualizado...")

		tmpPath := fmt.Sprintf("%s.tmp.%d", targetPath, time.Now().UnixNano())
		if err := os.WriteFile(tmpPath, embeddedBot, 0755); err == nil {
			_ = os.Remove(targetPath)
			if err := os.Rename(tmpPath, targetPath); err == nil {
				return targetPath, nil
			}
			_ = os.Remove(tmpPath)
		}

		if err := os.WriteFile(targetPath, embeddedBot, 0755); err != nil {
			return "", fmt.Errorf("falha ao extrair motor embedded: %w", err)
		}
		return targetPath, nil
	}

	return "", fmt.Errorf("os componentes essenciais de automação não foram encontrados no sistema ou a instalação está incompleta")
}
