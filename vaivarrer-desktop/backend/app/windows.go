//go:build windows

package app

import (
	"strings"
	"syscall"
	"unsafe"
)

type WindowEntry struct {
	Hwnd   uintptr `json:"hwnd"`
	Title  string  `json:"title"`
	IsGame bool    `json:"is_game"`
}

var (
	user32                   = syscall.NewLazyDLL("user32.dll")
	procEnumWindows          = user32.NewProc("EnumWindows")
	procGetWindowTextW       = user32.NewProc("GetWindowTextW")
	procGetWindowTextLengthW = user32.NewProc("GetWindowTextLengthW")
	procIsWindowVisible      = user32.NewProc("IsWindowVisible")
	procSetForegroundWindow  = user32.NewProc("SetForegroundWindow")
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
