//go:build windows

package app

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type WindowEntry struct {
	Hwnd   uintptr `json:"hwnd"`
	Title  string  `json:"title"`
	IsGame bool    `json:"is_game"`
}

type flashWInfo struct {
	cbSize    uint32
	hwnd      uintptr
	dwFlags   uint32
	uCount    uint32
	dwTimeout uint32
}

const (
	flashwStop      = 0
	flashwCaption   = 1
	flashwTray      = 2
	flashwAll       = 3
	flashwTimer     = 4
	flashwTimerNoFG = 12
)

var (
	user32                       = syscall.NewLazyDLL("user32.dll")
	procEnumWindows              = user32.NewProc("EnumWindows")
	procGetWindowTextW           = user32.NewProc("GetWindowTextW")
	procGetWindowTextLengthW     = user32.NewProc("GetWindowTextLengthW")
	procIsWindowVisible          = user32.NewProc("IsWindowVisible")
	procSetForegroundWindow      = user32.NewProc("SetForegroundWindow")
	procMessageBeep              = user32.NewProc("MessageBeep")
	procFlashWindowEx            = user32.NewProc("FlashWindowEx")
	procGetWindowThreadProcessId = user32.NewProc("GetWindowThreadProcessId")
)

func (s *Service) GetOpenWindows() []WindowEntry {
	var windows []WindowEntry

	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		vis, _, _ := procIsWindowVisible.Call(hwnd)
		if vis == 0 {
			return 1
		}

		length, _, _ := procGetWindowTextLengthW.Call(hwnd)
		if length == 0 {
			return 1
		}

		buf := make([]uint16, length+1)
		procGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(length+1))
		title := syscall.UTF16ToString(buf)
		title = strings.TrimSpace(title)

		// Ignore empty or system helper windows
		if title == "" || title == "Program Manager" || title == "Windows Input Experience" || title == "Settings" {
			return 1
		}

		lower := strings.ToLower(title)
		isGame := strings.Contains(lower, "fivem") || strings.Contains(lower, "grand theft auto") || strings.Contains(lower, "gta5") || strings.Contains(lower, "gta v")

		windows = append(windows, WindowEntry{
			Hwnd:   hwnd,
			Title:  title,
			IsGame: isGame,
		})

		return 1
	})

	procEnumWindows.Call(cb, 0)
	return windows
}

func (s *Service) FocusWindow(hwnd uintptr) bool {
	if hwnd == 0 {
		return false
	}
	r, _, _ := procSetForegroundWindow.Call(hwnd)
	return r != 0
}

// GetOwnWindowHwnd devolve o HWND da janela principal do VaiVarrer
func (s *Service) GetOwnWindowHwnd() uintptr {
	myPid := uint32(os.Getpid())
	var foundHwnd uintptr

	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		var pid uint32
		procGetWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
		if pid == myPid {
			vis, _, _ := procIsWindowVisible.Call(hwnd)
			if vis != 0 {
				foundHwnd = hwnd
				return 0 // Encontrada, parar enumeração
			}
		}
		return 1
	})

	procEnumWindows.Call(cb, 0)
	return foundHwnd
}

// AlertFatalError toca o autêntico som de erro crítico do Windows (MB_ICONHAND)
// e faz pulsar o ícone da aplicação na barra de tarefas (laranja/vermelho contínuo até focar a janela, estilo Rocket League).
func (s *Service) AlertFatalError() {
	// 1. Som de erro nativo do Windows (MB_ICONHAND / MB_ICONERROR = 0x10)
	go func() {
		procMessageBeep.Call(0x00000010)
	}()

	// 2. Pulsação contínua da barra de tarefas
	hwnd := s.GetOwnWindowHwnd()
	if hwnd != 0 {
		var fwi flashWInfo
		fwi.cbSize = uint32(unsafe.Sizeof(fwi))
		fwi.hwnd = hwnd
		fwi.dwFlags = flashwAll | flashwTimerNoFG
		fwi.uCount = 0 // pulsar continuamente até ao foco
		fwi.dwTimeout = 0
		procFlashWindowEx.Call(uintptr(unsafe.Pointer(&fwi)))
	}

	// 3. Notificar também via Wails WebviewWindow
	if appInstance := application.Get(); appInstance != nil {
		if w, ok := appInstance.Window.Get("main"); ok {
			w.Flash(true)
		}
	}
}

// StopAlert cancela qualquer pulsação ativa da barra de tarefas.
func (s *Service) StopAlert() {
	hwnd := s.GetOwnWindowHwnd()
	if hwnd != 0 {
		var fwi flashWInfo
		fwi.cbSize = uint32(unsafe.Sizeof(fwi))
		fwi.hwnd = hwnd
		fwi.dwFlags = flashwStop
		procFlashWindowEx.Call(uintptr(unsafe.Pointer(&fwi)))
	}

	if appInstance := application.Get(); appInstance != nil {
		if w, ok := appInstance.Window.Get("main"); ok {
			w.Flash(false)
		}
	}
}

func (s *Service) PreflightCheck(hwnd int) PreflightResult {
	// 1. Check window exists and is visible
	if hwnd != 0 {
		vis, _, _ := procIsWindowVisible.Call(uintptr(hwnd))
		if vis == 0 {
			return PreflightResult{OK: false, Code: 6, Message: "Nenhuma janela do FiveM / GTA V encontrada. Inicia o jogo antes de ligar o agente."}
		}
	}

	// 2. Check fullscreen exclusive via CitizenFX XML config
	ok, msg := checkFullscreenExclusive()
	if !ok {
		return PreflightResult{OK: false, Code: 10, Message: msg}
	}

	return PreflightResult{OK: true, Code: 0, Message: "OK"}
}

func checkFullscreenExclusive() (bool, string) {
	paths := []string{
		filepath.Join(os.Getenv("APPDATA"), "CitizenFX", "gta5_settings.xml"),
		filepath.Join(os.Getenv("USERPROFILE"), "Documents", "Rockstar Games", "GTA V", "settings.xml"),
	}
	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		
		if idx := strings.Index(string(data), "<Windowed"); idx >= 0 {
			chunk := string(data)[idx:]
			if end := strings.Index(chunk, "/>"); end >= 0 {
				chunk = chunk[:end]
				if strings.Contains(chunk, `value="1"`) {
					return false, "O FiveM está em modo 'Janela' (Windowed=1). Muda no FiveM para 'Ecrã Inteiro' (Fullscreen) para evitar bloqueio pelo anti-cheat."
				}
				if strings.Contains(chunk, `value="2"`) {
					return false, "O FiveM está em modo 'Janela Sem Bordas' (Windowed=2). Vai a: ESC → Definições → Gráficos → Tipo de Ecrã → 'Ecrã Inteiro' (Exclusive Fullscreen)."
				}
				if strings.Contains(chunk, `value="0"`) {
					return true, "Ecrã Inteiro Exclusivo (Windowed=0)"
				}
			}
		}
	}
	return true, "Configurações de ecrã OK (ficheiro XML não encontrado, assumindo compatível)"
}
