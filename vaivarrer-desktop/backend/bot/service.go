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
	"strings"
	"sync"
	"syscall"
	"time"

	"vaivarrer-desktop/backend/config"
	"vaivarrer-desktop/backend/hwid"
	"vaivarrer-desktop/backend/paths"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type Service struct {
	ctx    context.Context
	config *config.Service

	mu             sync.Mutex
	cmd            *exec.Cmd
	stoppingByUser bool

	sessionId   string
	apiURL      string
	accessToken string

	logMu        sync.Mutex
	stderrLines  []string
	combinedLogs []string

	OnExit       func()
	OnFatalError func()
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

// Start lança o bot Python universal de forma 100% segura.
//
// Fluxo:
//  1. Pede à API o payload encriptado do modelo (chave one-time por execução).
//  2. Lança o executável Python nativo SEM argumentos sensíveis na linha de comandos (proteção contra Process Inspection).
//  3. Envia o payload encriptado e as credenciais de sessão via stdin (pipe privado do SO).
//  4. Faz streaming de stdout/stderr para o frontend via Wails events.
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
	s.sessionId = sessionId
	s.apiURL = apiURL
	s.accessToken = accessToken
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

	// Obter HWID nativo da máquina de forma segura e instantânea (< 20ms)
	curHwid := hwid.GetHWID()
	if curHwid == "" || curHwid == "desktop-unknown" {
		return fmt.Errorf("identificador único do dispositivo (HWID) indisponível")
	}

	s.emit("bot:log", "[LOADING] A validar identidade do dispositivo...")

	// 1. Obter modelo da API e preparar executável em paralelo para acelerar o arranque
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

	// Anexar metadados de sessão ao payload stdin privado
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

	s.emit("bot:log", "[LOADING] A iniciar processo do motor de automação...")

	// 2. Lançar o subprocess sem expor credenciais na CLI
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

	s.mu.Lock()
	s.cmd = cmd
	s.mu.Unlock()

	s.emit("bot:log", "[LOADING] Processo do motor iniciado. A carregar componentes...")

	// 4. Enviar payload encriptado e metadados via stdin (100% privado)
	go func() {
		defer stdin.Close()
		if err := json.NewEncoder(stdin).Encode(modelPayload); err != nil {
			s.emit("bot:error", fmt.Sprintf("[ERRO] Falha ao enviar payload via stdin: %v", err))
		}
	}()

	// 5. Streaming de logs para o frontend e buffering em memória para diagnóstico de erros/crashes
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

	// 6. Goroutine para capturar o término do processo e código de saída
	go func() {
		err := cmd.Wait()

		// Garantir que todos os logs de stdout e stderr foram lidos dos pipes antes de prosseguir
		streamWg.Wait()

		s.mu.Lock()
		s.cmd = nil
		wasStoppedByUser := s.stoppingByUser
		s.stoppingByUser = false
		onExit := s.OnExit
		curSessionId := s.sessionId
		curApiURL := s.apiURL
		curAccessToken := s.accessToken
		s.mu.Unlock()

		if wasStoppedByUser {
			s.reportStopToAPI("USER_STOP_BUTTON", curSessionId, curApiURL, curAccessToken)
			s.closeSessionAPI(curSessionId, curApiURL, curAccessToken)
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

			// Determinar mensagem amigável com base no código de saída e stderr
			friendlyMsg := humanReadableBotError(exitCode, stderrTail, err.Error())

			// Reportar crash de imediato à API para que fique guardado na timeline da sessão
			s.reportCrashToAPI(exitCode, friendlyMsg, stderrTail, curSessionId, curApiURL, curAccessToken)
			s.closeSessionAPI(curSessionId, curApiURL, curAccessToken)

			// Alertar imediatamente utilizador com som nativo do Windows e pulsação da barra de tarefas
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

		s.closeSessionAPI(curSessionId, curApiURL, curAccessToken)
		if onExit != nil {
			onExit()
		}
		s.emit("bot:exit", map[string]any{"ok": true, "code": 0})
	}()

	return nil
}

// fetchModelPayload chama POST /models/:serverId/session-payload na API enviando o HWID validado.
func (s *Service) fetchModelPayload(apiURL, accessToken, serverId, hwid string) (map[string]any, error) {
	endpoint := fmt.Sprintf("%s/models/%s/session-payload", apiURL, serverId)

	client := &http.Client{Timeout: 60 * time.Second}
	bodyPayload := map[string]string{
		"hwid": hwid,
	}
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
	s.stoppingByUser = true
	s.emit("bot:log", "[INFO] A parar bot…")

	pid := s.cmd.Process.Pid
	if pid > 0 {
		// No Windows, matar toda a árvore de processos via taskkill /F /T para garantir que
		// executáveis em PyInstaller (bootloader + child python) e subprocessos não fiquem órfãos em background.
		killCmd := exec.Command("taskkill", "/F", "/T", "/PID", fmt.Sprintf("%d", pid))
		killCmd.SysProcAttr = &syscall.SysProcAttr{
			HideWindow:    true,
			CreationFlags: 0x08000000, // CREATE_NO_WINDOW
		}
		_ = killCmd.Run()
	}

	err := s.cmd.Process.Kill()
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

		s.logMu.Lock()
		tag := "[OUT]"
		if isErr {
			tag = "[ERR]"
			s.stderrLines = append(s.stderrLines, line)
			if len(s.stderrLines) > 120 {
				s.stderrLines = s.stderrLines[len(s.stderrLines)-120:]
			}
		}
		s.combinedLogs = append(s.combinedLogs, fmt.Sprintf("%s %s", tag, line))
		if len(s.combinedLogs) > 250 {
			s.combinedLogs = s.combinedLogs[len(s.combinedLogs)-250:]
		}
		s.logMu.Unlock()
	}
}

func humanReadableBotError(exitCode int, stderrTail, defaultErr string) string {
	if exitCode == 10 || strings.Contains(stderrTail, "[SCREEN_ERROR]") || strings.Contains(stderrTail, "Windowed=1") || strings.Contains(stderrTail, "Windowed=2") {
		return "O FiveM está em modo Janela (Windowed). Muda para 'Ecrã Inteiro' (Exclusive Fullscreen) no jogo para evitar bloqueio pelo anti-cheat."
	}
	if exitCode == 6 || strings.Contains(stderrTail, "[WINDOW_ERROR]") {
		return "Nenhuma janela do FiveM / GTA V encontrada aberta. Inicia o jogo antes de ligar o agente."
	}
	if exitCode == 2 || strings.Contains(stderrTail, "[LICENSE_ERROR]") {
		return "Erro na validação da licença ou hardware (HWID) não autorizado."
	}
	if exitCode == 3 || strings.Contains(stderrTail, "[MODEL_ERROR]") {
		if strings.Contains(stderrTail, "cv2") || strings.Contains(stderrTail, "OpenCV") {
			return "Erro no motor de visão: o módulo 'cv2' (OpenCV) não foi encontrado no executável. Por favor reinstala ou atualiza a aplicação."
		}
		for _, line := range strings.Split(stderrTail, "\n") {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "[MODEL_ERROR]") {
				return trimmed
			}
		}
		return "Falha ao carregar o modelo de visão neural ou dependências de IA."
	}
	if strings.Contains(stderrTail, "ModuleNotFoundError") || strings.Contains(stderrTail, "ImportError") || strings.Contains(stderrTail, "Failed to execute script") {
		if strings.Contains(stderrTail, "cv2") || strings.Contains(stderrTail, "OpenCV") {
			return "Erro no motor de visão: o módulo 'cv2' (OpenCV) não foi encontrado no executável. Por favor reinstala ou atualiza a aplicação."
		}
		for _, line := range strings.Split(stderrTail, "\n") {
			trimmed := strings.TrimSpace(line)
			if strings.HasPrefix(trimmed, "ModuleNotFoundError:") || strings.HasPrefix(trimmed, "ImportError:") {
				return fmt.Sprintf("Dependência em falta no executável: %s. Por favor reinstala ou atualiza a aplicação.", trimmed)
			}
		}
		return "Erro de inicialização do motor: dependência interna em falta. Por favor reinstala ou atualiza a aplicação."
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
	// Tentar extrair a última linha de erro/exceção Python no traceback
	lines := strings.Split(stderrTail, "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		trimmed := strings.TrimSpace(lines[i])
		if strings.Contains(trimmed, "Error:") || strings.Contains(trimmed, "Exception:") {
			return fmt.Sprintf("Erro do motor Python: %s", trimmed)
		}
	}
	if defaultErr != "" && defaultErr != "exit status 1" {
		return defaultErr
	}
	return fmt.Sprintf("Processo encerrou anormalmente com código %d", exitCode)
}

// reportCrashToAPI envia um evento BOT_CRASH detalhado diretamente à API backend
// com as últimas linhas de stderr e contexto de execução para troubleshooting do administrador.
func (s *Service) reportCrashToAPI(exitCode int, friendlyMsg, stderrTail, sessionId, apiURL, accessToken string) {
	if apiURL == "" || sessionId == "" || accessToken == "" {
		return
	}

	s.logMu.Lock()
	logsCopy := make([]string, len(s.combinedLogs))
	copy(logsCopy, s.combinedLogs)
	s.logMu.Unlock()

	logsTail := strings.Join(logsCopy, "\n")

	payloadData := map[string]any{
		"tipo": "BOT_CRASH",
		"meta": map[string]any{
			"exit_code":   exitCode,
			"error":       friendlyMsg,
			"stderr_tail": stderrTail,
			"logs_tail":   logsTail,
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

	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err == nil && resp != nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}
}

// reportStopToAPI envia um evento BOT_STOP à API backend quando o utilizador encerra propositadamente o bot.
func (s *Service) reportStopToAPI(reason, sessionId, apiURL, accessToken string) {
	if apiURL == "" || sessionId == "" || accessToken == "" {
		return
	}

	s.logMu.Lock()
	logsCopy := make([]string, len(s.combinedLogs))
	copy(logsCopy, s.combinedLogs)
	s.logMu.Unlock()
	logsTail := strings.Join(logsCopy, "\n")

	payloadData := map[string]any{
		"tipo": "BOT_STOP",
		"meta": map[string]any{
			"reason":      reason,
			"logs_tail":   logsTail,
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

	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Do(req)
	if err == nil && resp != nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}
}

// closeSessionAPI fecha a sessão aberta chamando a API backend diretamente.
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

	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Do(req)
	if err == nil && resp != nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}
}

// ensureExecutable devolve o caminho para o executável do bot.
// Se existir uma versão embedded compilada no binário Go (> 0 bytes), extrai-a silenciosamente para %LOCALAPPDATA%\VaiVarrer\bin.
// Caso contrário, procura um executável externo (modo dev).
func (s *Service) ensureExecutable() (string, error) {
	// 1. Prioridade Máxima: Procurar executável externo já instalado no disco ou na pasta do app (Inno Setup / standalone)
	candidate := paths.BotExecutablePath()
	if fi, err := os.Stat(candidate); err == nil && fi.Size() > 1024 {
		return candidate, nil
	}

	// 2. Fallback: Se houver binário embedded embutido no Go (> 1024 bytes, ignorando placeholder dummy)
	if len(embeddedBot) > 1024 {
		targetDir := filepath.Join(paths.AppHomeDir(), "bin")
		_ = os.MkdirAll(targetDir, 0755)
		targetPath := filepath.Join(targetDir, "vaivarrer-core.exe")

		expectedHash := sha256.Sum256(embeddedBot)

		// Verificar se o ficheiro em disco já existe e possui o mesmo hash SHA-256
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

		// Extrair silenciosamente para a pasta privada (com rename atómico para evitar corrupção)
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

	return "", fmt.Errorf("o executável do motor de automação (vaivarrer-bot.exe) não foi encontrado no teu sistema ou a instalação está incompleta (procurado em %s)", candidate)
}

