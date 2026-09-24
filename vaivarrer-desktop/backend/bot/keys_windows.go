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
// idênticos aos usados pelo motor Python (W, Shift, Espaço, E) usando SendInput nativo.
func ReleaseHeldKeys() {
	scancodes := []uint16{
		0x11, // W
		0x2A, // LSHIFT
		0x39, // SPACE
		0x12, // E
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
	vks := []uintptr{0x57, 0x10, 0xA0, 0x20, 0x45}
	for _, vk := range vks {
		procKeybdEventBot.Call(vk, 0, keyeventfKeyUp, 0)
	}
}
