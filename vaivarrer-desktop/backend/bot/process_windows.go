//go:build windows

package bot

import "syscall"

var (
	procOpenProcess      = kernel32.NewProc("OpenProcess")
	procTerminateProcess = kernel32.NewProc("TerminateProcess")
)

// forceTerminatePID is a last-resort kill via Win32 OpenProcess + TerminateProcess.
// Used when taskkill and cmd.Process.Kill() both fail within the timeout.
func forceTerminatePID(pid int) {
	if pid <= 0 {
		return
	}
	h, _, _ := procOpenProcess.Call(
		uintptr(processTerminate),
		0,
		uintptr(uint32(pid)),
	)
	if h == 0 {
		return
	}
	defer func() { _ = syscall.CloseHandle(syscall.Handle(h)) }()
	procTerminateProcess.Call(h, 1)
}
