//go:build windows

package bot

import (
	"syscall"
)

var (
	user32Bot         = syscall.NewLazyDLL("user32.dll")
	procKeybdEventBot = user32Bot.NewProc("keybd_event")
)

const (
	keyeventfKeyUp = 0x0002
)

// ReleaseHeldKeys envia eventos de libertação de tecla (KEYEVENTF_KEYUP)
// para W, Shift, Espaço e E, garantindo que nenhuma tecla de movimentação
// ou ação do jogo fique presa no Windows após o encerramento do bot.
func ReleaseHeldKeys() {
	keys := []struct {
		vk   uintptr
		scan uintptr
	}{
		{0x57, 0x11}, // VK_W ('W'), scancode 0x11
		{0x10, 0x2A}, // VK_SHIFT, scancode 0x2A
		{0xA0, 0x2A}, // VK_LSHIFT, scancode 0x2A
		{0x20, 0x39}, // VK_SPACE, scancode 0x39
		{0x45, 0x12}, // VK_E ('E'), scancode 0x12
	}

	for _, k := range keys {
		procKeybdEventBot.Call(k.vk, k.scan, keyeventfKeyUp, 0)
	}
}
