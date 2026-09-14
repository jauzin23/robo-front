package main

import (
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")
	comctl32 = syscall.NewLazyDLL("comctl32.dll")
	dwmapi   = syscall.NewLazyDLL("dwmapi.dll")

	procRegisterClassExW      = user32.NewProc("RegisterClassExW")
	procCreateWindowExW       = user32.NewProc("CreateWindowExW")
	procDefWindowProcW        = user32.NewProc("DefWindowProcW")
	procShowWindow            = user32.NewProc("ShowWindow")
	procUpdateWindow          = user32.NewProc("UpdateWindow")
	procGetMessageW           = user32.NewProc("GetMessageW")
	procTranslateMessage      = user32.NewProc("TranslateMessage")
	procDispatchMessageW      = user32.NewProc("DispatchMessageW")
	procPostQuitMessage       = user32.NewProc("PostQuitMessage")
	procPostMessageW          = user32.NewProc("PostMessageW")
	procGetSystemMetrics      = user32.NewProc("GetSystemMetrics")
	procBeginPaint            = user32.NewProc("BeginPaint")
	procEndPaint              = user32.NewProc("EndPaint")
	procDrawTextW             = user32.NewProc("DrawTextW")
	procSendMessageW          = user32.NewProc("SendMessageW")
	procLoadCursorW           = user32.NewProc("LoadCursorW")
	procInvalidateRect        = user32.NewProc("InvalidateRect")

	procCreateSolidBrush      = gdi32.NewProc("CreateSolidBrush")
	procCreateFontW           = gdi32.NewProc("CreateFontW")
	procSetTextColor          = gdi32.NewProc("SetTextColor")
	procSetBkMode             = gdi32.NewProc("SetBkMode")
	procSelectObject          = gdi32.NewProc("SelectObject")
	procDeleteObject          = gdi32.NewProc("DeleteObject")

	procInitCommonControlsEx  = comctl32.NewProc("InitCommonControlsEx")
	procDwmSetWindowAttribute = dwmapi.NewProc("DwmSetWindowAttribute")
)

const (
	WS_POPUP         = 0x80000000
	WS_VISIBLE       = 0x10000000
	WS_CHILD         = 0x40000000
	WS_CLIPCHILDREN  = 0x02000000
	WS_EX_TOPMOST    = 0x00000008
	WS_EX_TOOLWINDOW = 0x00000080

	SM_CXSCREEN = 0
	SM_CYSCREEN = 1

	WM_DESTROY = 0x0002
	WM_PAINT   = 0x000F
	WM_CLOSE   = 0x0010
	WM_USER    = 0x0400

	PBS_MARQUEE    = 0x08
	PBM_SETMARQUEE = WM_USER + 10

	DT_CENTER     = 0x00000001
	DT_VCENTER    = 0x00000004
	DT_SINGLELINE = 0x00000020

	TRANSPARENT = 1

	DWMWA_WINDOW_CORNER_PREFERENCE = 33
	DWMWCP_ROUND                   = 2
)

type WNDCLASSEXW struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     uintptr
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

type MSG struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      struct{ X, Y int32 }
}

type PAINTSTRUCT struct {
	Hdc         uintptr
	FErase      int32
	RcPaint     RECT
	FRestore    int32
	FIncUpdate  int32
	RgbReserved [32]byte
}

type RECT struct {
	Left, Top, Right, Bottom int32
}

type INITCOMMONCONTROLSEX struct {
	DwSize uint32
	DwICC  uint32
}

func utf16Ptr(s string) *uint16 {
	p, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		return nil
	}
	return p
}

func rgb(r, g, b byte) uint32 {
	return uint32(r) | (uint32(g) << 8) | (uint32(b) << 16)
}

var (
	statusMu   sync.Mutex
	statusText = "A instalar atualização..."
	mainHwnd   uintptr
)

func setStatus(text string) {
	statusMu.Lock()
	statusText = text
	statusMu.Unlock()
	if mainHwnd != 0 {
		procInvalidateRect.Call(mainHwnd, 0, 1)
	}
}

func wndProc(hwnd uintptr, msg uint32, wParam, lParam uintptr) uintptr {
	switch msg {
	case WM_PAINT:
		var ps PAINTSTRUCT
		hdc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		if hdc != 0 {
			// 1. Título: "VaiVarrer"
			hFontTitle, _, _ := procCreateFontW.Call(
				22, 0, 0, 0, 700, 0, 0, 0, 0, 0, 0, 0, 0,
				uintptr(unsafe.Pointer(utf16Ptr("Segoe UI"))),
			)
			oldFont, _, _ := procSelectObject.Call(hdc, hFontTitle)
			procSetBkMode.Call(hdc, uintptr(TRANSPARENT))
			procSetTextColor.Call(hdc, uintptr(rgb(250, 250, 250)))

			rTitle := RECT{Left: 0, Top: 60, Right: 320, Bottom: 95}
			titleText := utf16Ptr("VaiVarrer")
			procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(titleText)), uintptr(len("VaiVarrer")), uintptr(unsafe.Pointer(&rTitle)), uintptr(DT_CENTER|DT_SINGLELINE))

			// 2. Subtítulo: Estado
			statusMu.Lock()
			curStatus := statusText
			statusMu.Unlock()

			hFontSub, _, _ := procCreateFontW.Call(
				14, 0, 0, 0, 400, 0, 0, 0, 0, 0, 0, 0, 0,
				uintptr(unsafe.Pointer(utf16Ptr("Segoe UI"))),
			)
			procSelectObject.Call(hdc, hFontSub)
			procSetTextColor.Call(hdc, uintptr(rgb(161, 161, 170))) // zinc-400

			rSub := RECT{Left: 16, Top: 100, Right: 304, Bottom: 130}
			statusPtr := utf16Ptr(curStatus)
			procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(statusPtr)), uintptr(len([]rune(curStatus))), uintptr(unsafe.Pointer(&rSub)), uintptr(DT_CENTER|DT_SINGLELINE))

			// Limpar recursos GDI
			procSelectObject.Call(hdc, oldFont)
			procDeleteObject.Call(hFontTitle)
			procDeleteObject.Call(hFontSub)

			procEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		}
		return 0

	case WM_DESTROY:
		procPostQuitMessage.Call(0)
		return 0
	}

	ret, _, _ := procDefWindowProcW.Call(hwnd, uintptr(msg), wParam, lParam)
	return ret
}

func main() {
	var waitPID int
	var source string
	var target string
	var relaunch bool

	flag.IntVar(&waitPID, "wait-pid", 0, "PID of the parent process to wait for")
	flag.StringVar(&source, "source", "", "Path to the new executable")
	flag.StringVar(&target, "target", "", "Path to the original executable to be replaced")
	flag.BoolVar(&relaunch, "relaunch", false, "Whether to launch the target after replacing")
	flag.Parse()

	if source == "" || target == "" {
		fmt.Fprintln(os.Stderr, "Error: --source and --target are required")
		os.Exit(1)
	}

	runtime.LockOSThread()

	// 1. Inicializar Common Controls para a barra de progresso
	icex := INITCOMMONCONTROLSEX{
		DwSize: uint32(unsafe.Sizeof(INITCOMMONCONTROLSEX{})),
		DwICC:  0x00000020, // ICC_PROGRESS_CLASS
	}
	procInitCommonControlsEx.Call(uintptr(unsafe.Pointer(&icex)))

	// 2. Registar classe da janela
	className := utf16Ptr("VaiVarrerUpdaterSplashClass")
	hCursor, _, _ := procLoadCursorW.Call(0, uintptr(32512)) // IDC_ARROW
	bgBrush, _, _ := procCreateSolidBrush.Call(uintptr(rgb(17, 18, 20))) // #111214 (Discord dark)

	wc := WNDCLASSEXW{
		CbSize:        uint32(unsafe.Sizeof(WNDCLASSEXW{})),
		LpfnWndProc:   syscall.NewCallback(wndProc),
		HCursor:       hCursor,
		HbrBackground: bgBrush,
		LpszClassName: className,
	}
	procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	// 3. Criar janela quadrada e centrada (320x220)
	winW := int32(320)
	winH := int32(220)
	screenW, _, _ := procGetSystemMetrics.Call(SM_CXSCREEN)
	screenH, _, _ := procGetSystemMetrics.Call(SM_CYSCREEN)
	x := (int32(screenW) - winW) / 2
	y := (int32(screenH) - winH) / 2

	hwnd, _, _ := procCreateWindowExW.Call(
		uintptr(WS_EX_TOPMOST|WS_EX_TOOLWINDOW),
		uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(utf16Ptr("VaiVarrer Updater"))),
		uintptr(WS_POPUP|WS_VISIBLE|WS_CLIPCHILDREN),
		uintptr(x), uintptr(y), uintptr(winW), uintptr(winH),
		0, 0, 0, 0,
	)

	if hwnd == 0 {
		// Se não conseguir criar janela gráfica, executa swap diretamente
		performSwap(waitPID, source, target, relaunch)
		os.Exit(0)
	}

	mainHwnd = hwnd

	// Cantos arredondados no Windows 11
	cornerPref := uint32(DWMWCP_ROUND)
	procDwmSetWindowAttribute.Call(
		hwnd,
		uintptr(DWMWA_WINDOW_CORNER_PREFERENCE),
		uintptr(unsafe.Pointer(&cornerPref)),
		uintptr(unsafe.Sizeof(cornerPref)),
	)

	// Barra de progresso animada contínua (Marquee)
	progressHwnd, _, _ := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(utf16Ptr("msctls_progress32"))),
		0,
		uintptr(WS_CHILD|WS_VISIBLE|PBS_MARQUEE),
		40, 150, 240, 5,
		hwnd, 0, 0, 0,
	)
	if progressHwnd != 0 {
		procSendMessageW.Call(progressHwnd, uintptr(PBM_SETMARQUEE), 1, 30)
	}

	procShowWindow.Call(hwnd, 5) // SW_SHOW
	procUpdateWindow.Call(hwnd)

	// Executar swap em background
	go func() {
		defer func() {
			time.Sleep(200 * time.Millisecond)
			procPostMessageW.Call(hwnd, uintptr(WM_CLOSE), 0, 0)
		}()

		performSwap(waitPID, source, target, relaunch)
	}()

	// Loop de mensagens do Windows
	var msg MSG
	for {
		ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if ret == 0 || int32(ret) == -1 {
			break
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
		procDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
	}

	os.Exit(0)
}

func performSwap(waitPID int, source, target string, relaunch bool) {
	if waitPID > 0 {
		timeout := time.After(30 * time.Second)
		ticker := time.NewTicker(150 * time.Millisecond)
		defer ticker.Stop()

	waitLoop:
		for {
			select {
			case <-timeout:
				break waitLoop
			case <-ticker.C:
				p, err := os.FindProcess(waitPID)
				if err == nil {
					go func() {
						_, _ = p.Wait()
					}()
				}

				// Testar se o ficheiro alvo já foi libertado pelo Windows
				f, err := os.OpenFile(target, os.O_RDWR|os.O_APPEND, 0)
				if err == nil {
					f.Close()
					break waitLoop
				}
			}
		}
	}

	setStatus("A substituir ficheiros...")

	// Tentativa 1: Rename direto
	err := os.Rename(source, target)
	if err != nil {
		// Tentativa 2: Rename aside se estiver bloqueado em cache
		aside := fmt.Sprintf("%s.old.%d", target, time.Now().UnixNano())
		if rErr := os.Rename(target, aside); rErr == nil {
			if rErr2 := os.Rename(source, target); rErr2 == nil {
				_ = os.Remove(aside)
			} else {
				_ = copyFile(source, target)
				_ = os.Remove(aside)
				_ = os.Remove(source)
			}
		} else {
			// Tentativa 3: Copy com truncagem
			_ = copyFile(source, target)
			_ = os.Remove(source)
		}
	}

	if relaunch {
		setStatus("A reiniciar VaiVarrer...")
		cmd := exec.Command(target)
		cmd.SysProcAttr = &syscall.SysProcAttr{
			HideWindow:    true,
			CreationFlags: 0x08000000, // CREATE_NO_WINDOW
		}
		_ = cmd.Start()
	}
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0755)
	if err != nil {
		return err
	}
	defer out.Close()

	_, err = io.Copy(out, in)
	if err != nil {
		return err
	}

	return out.Sync()
}
