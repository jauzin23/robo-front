//go:build windows

package updater

import (
	"fmt"
	"path/filepath"
	"syscall"
	"unsafe"
)

// launchInstaller executa o instalador Inno Setup com privilégios de administrador ("runas")
// para permitir que o UAC do Windows solicite autorização sem erro 740.
func launchInstaller(installerPath string) error {
	verb, err := syscall.UTF16PtrFromString("runas")
	if err != nil {
		return err
	}
	file, err := syscall.UTF16PtrFromString(installerPath)
	if err != nil {
		return err
	}
	params, err := syscall.UTF16PtrFromString("/SILENT /CLOSEAPPLICATIONS /RESTARTAPPLICATIONS")
	if err != nil {
		return err
	}
	dir, err := syscall.UTF16PtrFromString(filepath.Dir(installerPath))
	if err != nil {
		return err
	}

	shell32 := syscall.NewLazyDLL("shell32.dll")
	procShellExecuteW := shell32.NewProc("ShellExecuteW")

	ret, _, callErr := procShellExecuteW.Call(
		0,
		uintptr(unsafe.Pointer(verb)),
		uintptr(unsafe.Pointer(file)),
		uintptr(unsafe.Pointer(params)),
		uintptr(unsafe.Pointer(dir)),
		1, // SW_SHOWNORMAL
	)

	if ret <= 32 {
		return fmt.Errorf("ShellExecuteW devolveu código %d: %v", ret, callErr)
	}
	return nil
}
