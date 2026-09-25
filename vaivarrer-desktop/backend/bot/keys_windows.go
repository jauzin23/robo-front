//go:build windows

package bot

import (
	"syscall"
	"unsafe"
)

var (
	user32Bot         = syscall.NewLazyDLL("user32.dll")
	procKeybdEventBot = user32Bot.NewProc("keybd_event")
	procSendInput     = user32Bot.NewProc("SendInput")
)

const (
	inputKeyboard     = 1
	keyeventfKeyUp    = 0x0002
	keyeventfScancode = 0x0008
)

type keybdInput struct {
	wVk         uint16
	wScan       uint16
	dwFlags     uint32
	time        uint32
	dwExtraInfo uintptr
}

type inputUnion struct {
	ki keybdInput
	_  [8]byte // 32 bytes union on 64-bit Windows to match MOUSEINPUT size
}

type inputEntry struct {
	inputType uint32
	_         uint32 // 8-byte alignment padding
	u         inputUnion
}

// ReleaseHeldKeys envia eventos de libertação de tecla (KEYUP) com scancodes de hardware
// e Virtual Keys abrangentes (W, A, S, D, LShift, RShift, Ctrl, Alt, Espaço, E, Q, Enter, F8, Esc).
func ReleaseHeldKeys() {
	scancodes := []uint16{
		0x11, // W
		0x1E, // A
		0x1F, // S
		0x20, // D
		0x2A, // LSHIFT
		0x36, // RSHIFT
		0x1D, // LCTRL
		0x38, // LALT
		0x39, // SPACE
		0x12, // E
		0x10, // Q
		0x1C, // ENTER
		0x42, // F8
		0x01, // ESC
	}

	if procSendInput.Find() == nil {
		inputs := make([]inputEntry, len(scancodes))
		for i, sc := range scancodes {
			inputs[i].inputType = inputKeyboard
			inputs[i].u.ki.wScan = sc
			inputs[i].u.ki.dwFlags = keyeventfScancode | keyeventfKeyUp
		}

		procSendInput.Call(
			uintptr(len(inputs)),
			uintptr(unsafe.Pointer(&inputs[0])),
			uintptr(unsafe.Sizeof(inputs[0])),
		)
	}

	// Fallback adicional via keybd_event para virtual keys legadas
	vks := []uintptr{
		0x57, // W
		0x41, // A
		0x53, // S
		0x44, // D
		0x10, // SHIFT
		0xA0, // LSHIFT
		0xA1, // RSHIFT
		0x11, // CTRL
		0xA2, // LCTRL
		0x12, // ALT
		0xA4, // LALT
		0x20, // SPACE
		0x45, // E
		0x51, // Q
		0x0D, // ENTER
		0x77, // F8
		0x1B, // ESC
	}
	for _, vk := range vks {
		procKeybdEventBot.Call(vk, 0, keyeventfKeyUp, 0)
	}
}
