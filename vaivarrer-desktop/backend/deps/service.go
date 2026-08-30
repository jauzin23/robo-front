package deps

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	"vaivarrer-desktop/backend/paths"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Status do driver Interception.
// Na nova arquitectura (installer bundled), os deps vêm pré-instalados.
// Esta struct mantém-se para compatibilidade com o frontend.
type Status struct {
	InterceptionInstalled string `json:"interceptionInstalled"` // "yes" | "no" | "unknown"
	CheckerReady          bool   `json:"checkerReady"`
	InstallerReady        bool   `json:"installerReady"`
}

type Service struct {
	ctx context.Context
}

func New() *Service {
	return &Service{}
}

func (s *Service) Startup(ctx context.Context) {
	s.ctx = ctx
}

// GetStatus verifica o estado do driver Interception.
// Prioridade:
//  1. Verificação via registry (mais fiável)
//  2. Checker bundled no installer (se presente no AppData)
func (s *Service) GetStatus() Status {
	st := Status{InterceptionInstalled: "unknown"}

	// 1. Verificação via registry (não requer ficheiro externo)
	installedByRegistry := s.isDriverInRegistry()
	if installedByRegistry {
		st.InterceptionInstalled = "yes"
		st.CheckerReady = true
		st.InstallerReady = true
		return st
	}

	// 2. Tentar checker bundled (se o installer o deixou)
	depsDir := filepath.Join(paths.AppHomeDir(), "deps")
	checker := filepath.Join(depsDir, "check-interception.exe")
	if _, err := os.Stat(checker); err == nil {
		st.CheckerReady = true
		ok, known := s.runChecker(checker)
		if known {
			if ok {
				st.InterceptionInstalled = "yes"
			} else {
				st.InterceptionInstalled = "no"
			}
		}
	} else {
		// Registry disse que não está instalado
		st.InterceptionInstalled = "no"
		st.CheckerReady = false
	}

	// Verificar se temos o installer bundled
	installer := filepath.Join(depsDir, "install-interception.exe")
	if _, err := os.Stat(installer); err == nil {
		st.InstallerReady = true
	}

	return st
}

// isDriverInRegistry verifica se os filtros do Interception estão no registry.
func (s *Service) isDriverInRegistry() bool {
	kbdCmd := exec.Command(
		"reg", "query",
		`HKLM\System\CurrentControlSet\Control\Class\{4d36e96b-e325-11ce-bfc1-08002be10318}`,
		"/v", "UpperFilters",
	)
	kbdCmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	kbdOut, _ := kbdCmd.CombinedOutput()

	mouCmd := exec.Command(
		"reg", "query",
		`HKLM\System\CurrentControlSet\Control\Class\{4d36e96f-e325-11ce-bfc1-08002be10318}`,
		"/v", "UpperFilters",
	)
	mouCmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	mouOut, _ := mouCmd.CombinedOutput()

	kbdOk := strings.Contains(strings.ToLower(string(kbdOut)), "keyboard")
	mouOk := strings.Contains(strings.ToLower(string(mouOut)), "mouse")

	return kbdOk && mouOk
}

// InstallInterception instala o driver usando o instalador bundled.
// Na nova arquitectura, o instalador Inno Setup já o instala automaticamente.
// Este método é o fallback para quando o utilizador abre a app sem ter passado pelo installer.
func (s *Service) InstallInterception() error {
	if s.ctx == nil {
		return fmt.Errorf("app não pronto")
	}

	depsDir := filepath.Join(paths.AppHomeDir(), "deps")
	installer := filepath.Join(depsDir, "install-interception.exe")

	if _, err := os.Stat(installer); err != nil {
		return fmt.Errorf("instalador não encontrado. Por favor, reinstala a aplicação usando o installer oficial (VaiVarrer-Setup.exe)")
	}

	runtime.EventsEmit(s.ctx, "deps:log", "A instalar driver Interception (requer reinício)...")

	psCmd := fmt.Sprintf(
		"Start-Process -FilePath '%s' -ArgumentList '/install' -Verb RunAs -Wait; exit $LASTEXITCODE",
		strings.ReplaceAll(installer, "'", "''"),
	)

	cmd := exec.Command("powershell.exe", "-NoProfile", "-Command", psCmd)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, runErr := cmd.CombinedOutput()

	output := strings.ToLower(string(out))
	if strings.Contains(output, "could not write to \\system32\\drivers") {
		runtime.EventsEmit(s.ctx, "deps:log", "Driver Interception já presente.")
		runtime.EventsEmit(s.ctx, "deps:done", map[string]any{"ok": true})
		return nil
	}

	if runErr != nil {
		runtime.EventsEmit(s.ctx, "deps:log", fmt.Sprintf("Falha na instalação: %v", runErr))
		runtime.EventsEmit(s.ctx, "deps:done", map[string]any{"ok": false})
		return runErr
	}

	runtime.EventsEmit(s.ctx, "deps:log", "Instalação concluída. Reinicia o PC para activar.")
	runtime.EventsEmit(s.ctx, "deps:done", map[string]any{"ok": true})
	return nil
}

// DownloadDependency é um stub para compatibilidade com o frontend.
// Na nova arquitectura, os binários vêm bundled no installer.
func (s *Service) DownloadDependency(name string) error {
	runtime.EventsEmit(s.ctx, "deps:log",
		fmt.Sprintf("Dependência '%s' deve vir incluída no installer. Reinstala a aplicação.", name))
	return fmt.Errorf("dependência '%s' não disponível — reinstala via VaiVarrer-Setup.exe", name)
}

func (s *Service) runChecker(checkerPath string) (bool, bool) {
	cmd := exec.Command(checkerPath)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.CombinedOutput()
	output := strings.ToLower(string(out))

	if strings.Contains(output, "not installed") || strings.Contains(output, "fail") ||
		strings.Contains(output, "error") {
		return false, true
	}

	if err == nil {
		if len(output) == 0 || strings.Contains(output, "ok") ||
			strings.Contains(output, "installed") || strings.Contains(output, "yes") {
			return true, true
		}
	}

	return false, false
}
