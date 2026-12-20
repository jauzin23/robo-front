//go:build !windows

package bot

import "fmt"

func captureWindowJPEG(hwnd uintptr, maxWidth int, quality int) (string, int, int, error) {
	return "", 0, 0, fmt.Errorf("captura nativa disponível apenas no Windows")
}
