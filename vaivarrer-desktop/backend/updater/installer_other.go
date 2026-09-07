//go:build !windows

package updater

import (
	"errors"
)

func launchInstaller(installerPath string) error {
	return errors.New("execução do instalador só é suportada em ambiente Windows")
}
