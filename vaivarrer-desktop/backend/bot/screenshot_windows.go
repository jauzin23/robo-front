//go:build windows

package bot

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/jpeg"
	"syscall"
	"unsafe"

	"golang.org/x/image/draw"
)

const (
	pwRenderFullContent = 0x00000002
	biRGB               = 0
	dibRGBColors        = 0
	srcCopy             = 0x00CC0020
	gaRoot              = 2
)

type winRect struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}

type bitmapInfoHeader struct {
	BiSize          uint32
	BiWidth         int32
	BiHeight        int32
	BiPlanes        uint16
	BiBitCount      uint16
	BiCompression   uint32
	BiSizeImage     uint32
	BiXPelsPerMeter int32
	BiYPelsPerMeter int32
	BiClrUsed       uint32
	BiClrImportant  uint32
}

type bitmapInfo struct {
	BmiHeader bitmapInfoHeader
	BmiColors [1]uint32
}

var (
	ssUser32              = syscall.NewLazyDLL("user32.dll")
	ssGdi32               = syscall.NewLazyDLL("gdi32.dll")
	procIsWindow          = ssUser32.NewProc("IsWindow")
	procIsIconic          = ssUser32.NewProc("IsIconic")
	procGetWindowRect     = ssUser32.NewProc("GetWindowRect")
	procPrintWindow       = ssUser32.NewProc("PrintWindow")
	procGetDC             = ssUser32.NewProc("GetDC")
	procReleaseDC         = ssUser32.NewProc("ReleaseDC")
	procGetForegroundWin  = ssUser32.NewProc("GetForegroundWindow")
	procGetAncestor       = ssUser32.NewProc("GetAncestor")
	procCreateCompatDC    = ssGdi32.NewProc("CreateCompatibleDC")
	procCreateDIBSection  = ssGdi32.NewProc("CreateDIBSection")
	procSelectObject      = ssGdi32.NewProc("SelectObject")
	procBitBlt            = ssGdi32.NewProc("BitBlt")
	procDeleteObject      = ssGdi32.NewProc("DeleteObject")
	procDeleteDC          = ssGdi32.NewProc("DeleteDC")
)

func isWindowForeground(hwnd uintptr) bool {
	fg, _, _ := procGetForegroundWin.Call()
	if fg == 0 {
		return false
	}
	if fg == hwnd {
		return true
	}
	root, _, _ := procGetAncestor.Call(fg, gaRoot)
	return root == hwnd
}

func hasNonBlackPixels(bgra []byte, w, h int) bool {
	if len(bgra) < 4 || w <= 0 || h <= 0 {
		return false
	}
	stepX := max(1, w/16)
	stepY := max(1, h/16)
	for y := stepY / 2; y < h; y += stepY {
		row := y * w * 4
		for x := stepX / 2; x < w; x += stepX {
			i := row + x*4
			if i+2 < len(bgra) && (bgra[i] != 0 || bgra[i+1] != 0 || bgra[i+2] != 0) {
				return true
			}
		}
	}
	return false
}

// captureWindowJPEG captura exclusivamente a janela indicada (HWND), redimensiona
// mantendo a proporção até maxWidth e devolve o JPEG em base64.
func captureWindowJPEG(hwnd uintptr, maxWidth int, quality int) (string, int, int, error) {
	if hwnd == 0 {
		return "", 0, 0, fmt.Errorf("nenhuma janela do jogo selecionada")
	}

	if ok, _, _ := procIsWindow.Call(hwnd); ok == 0 {
		return "", 0, 0, fmt.Errorf("janela do jogo já não está aberta")
	}
	if iconic, _, _ := procIsIconic.Call(hwnd); iconic != 0 {
		return "", 0, 0, fmt.Errorf("janela do jogo está minimizada")
	}

	var rect winRect
	if ok, _, _ := procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&rect))); ok == 0 {
		return "", 0, 0, fmt.Errorf("não foi possível obter as dimensões da janela")
	}

	w := int(rect.Right - rect.Left)
	h := int(rect.Bottom - rect.Top)
	if w <= 0 || h <= 0 {
		return "", 0, 0, fmt.Errorf("dimensões inválidas da janela (%dx%d)", w, h)
	}

	screenDC, _, _ := procGetDC.Call(0)
	if screenDC == 0 {
		return "", 0, 0, fmt.Errorf("falha ao obter contexto gráfico do Windows")
	}
	defer procReleaseDC.Call(0, screenDC)

	memDC, _, _ := procCreateCompatDC.Call(screenDC)
	if memDC == 0 {
		return "", 0, 0, fmt.Errorf("falha ao criar contexto gráfico em memória")
	}
	defer procDeleteDC.Call(memDC)

	var bi bitmapInfo
	bi.BmiHeader.BiSize = uint32(unsafe.Sizeof(bi.BmiHeader))
	bi.BmiHeader.BiWidth = int32(w)
	bi.BmiHeader.BiHeight = -int32(h) // top-down DIB
	bi.BmiHeader.BiPlanes = 1
	bi.BmiHeader.BiBitCount = 32
	bi.BmiHeader.BiCompression = biRGB

	var bits unsafe.Pointer
	hBitmap, _, _ := procCreateDIBSection.Call(
		memDC,
		uintptr(unsafe.Pointer(&bi)),
		dibRGBColors,
		uintptr(unsafe.Pointer(&bits)),
		0,
		0,
	)
	if hBitmap == 0 || bits == nil {
		return "", 0, 0, fmt.Errorf("falha ao alocar buffer de captura (%dx%d)", w, h)
	}
	defer procDeleteObject.Call(hBitmap)

	oldObj, _, _ := procSelectObject.Call(memDC, hBitmap)
	defer procSelectObject.Call(memDC, oldObj)

	byteLen := w * h * 4
	pixels := unsafe.Slice((*byte)(bits), byteLen)

	// 1. Tentar captura isolada da janela via DWM (funciona mesmo com janelas sobrepostas / Alt+Tab)
	printed, _, _ := procPrintWindow.Call(hwnd, memDC, pwRenderFullContent)
	captured := printed != 0 && hasNonBlackPixels(pixels, w, h)

	// 2. Fallback para DirectX Fullscreen Exclusivo apenas quando a janela do jogo está em primeiro plano
	if !captured {
		if !isWindowForeground(hwnd) {
			return "", 0, 0, fmt.Errorf("janela do jogo em segundo plano ou indisponível para captura")
		}
		ok, _, _ := procBitBlt.Call(
			memDC,
			0,
			0,
			uintptr(w),
			uintptr(h),
			screenDC,
			uintptr(rect.Left),
			uintptr(rect.Top),
			srcCopy,
		)
		if ok == 0 || !hasNonBlackPixels(pixels, w, h) {
			return "", 0, 0, fmt.Errorf("imagem da janela do jogo indisponível")
		}
	}

	rgba := image.NewRGBA(image.Rect(0, 0, w, h))
	dst := rgba.Pix
	for i := 0; i < byteLen; i += 4 {
		dst[i] = pixels[i+2]   // R
		dst[i+1] = pixels[i+1] // G
		dst[i+2] = pixels[i]   // B
		dst[i+3] = 255         // A
	}

	var finalImg image.Image = rgba
	finalW, finalH := w, h
	if maxWidth > 0 && w > maxWidth {
		finalW = maxWidth
		finalH = max(1, int(float64(h)*float64(maxWidth)/float64(w)))
		scaled := image.NewRGBA(image.Rect(0, 0, finalW, finalH))
		draw.BiLinear.Scale(scaled, scaled.Bounds(), rgba, rgba.Bounds(), draw.Over, nil)
		finalImg = scaled
	}

	if quality <= 0 || quality > 100 {
		quality = 65
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, finalImg, &jpeg.Options{Quality: quality}); err != nil {
		return "", 0, 0, fmt.Errorf("falha ao codificar JPEG: %w", err)
	}

	return base64.StdEncoding.EncodeToString(buf.Bytes()), finalW, finalH, nil
}
