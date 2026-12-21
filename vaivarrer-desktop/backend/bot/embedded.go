//go:build bundled

package bot

import (
	"crypto/ed25519"
	"crypto/sha256"
	_ "embed"
	"errors"
	"path/filepath"
	"sync"
	"vaivarrer-desktop/backend/paths"
)

//go:embed bin/engine.zip
var archive []byte

//go:embed bin/engine.sig
var signature []byte

var installMu sync.Mutex

func prepareEngine() { go func() { _, _ = enginePath() }() }

func enginePath() (string, error) {
	installMu.Lock()
	defer installMu.Unlock()
	sum := sha256.Sum256(archive)
	if len(signature) != 96 || !ed25519.Verify(signature[:32], sum[:], signature[32:]) {
		return "", errors.New("pacote do motor inválido")
	}
	return installEngine(filepath.Join(paths.AppHomeDir(), "engines"), archive, probeEngine)
}
