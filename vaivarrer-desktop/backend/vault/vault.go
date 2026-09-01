package vault

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
	"vaivarrer-desktop/backend/paths"
)

type Credentials struct {
	RefreshToken string `json:"refreshToken"`
	LicenseKey   string `json:"licenseKey"`
	SavedAt      int64  `json:"savedAt"`
}

var mu sync.Mutex

func vaultPath() string {
	return filepath.Join(paths.AppHomeDir(), "vault.bin")
}

// SaveCredentials encripta e persiste os tokens e chave de licença no cofre nativo.
func SaveCredentials(refreshToken, licenseKey string) error {
	mu.Lock()
	defer mu.Unlock()

	creds := Credentials{
		RefreshToken: refreshToken,
		LicenseKey:   licenseKey,
		SavedAt:      time.Now().Unix(),
	}

	raw, err := json.Marshal(creds)
	if err != nil {
		return err
	}

	encrypted, err := encrypt(raw)
	if err != nil {
		return err
	}

	return os.WriteFile(vaultPath(), encrypted, 0600)
}

// LoadCredentials recupera e desencripta as credenciais guardadas.
func LoadCredentials() (*Credentials, error) {
	mu.Lock()
	defer mu.Unlock()

	enc, err := os.ReadFile(vaultPath())
	if err != nil {
		return nil, err
	}

	raw, err := decrypt(enc)
	if err != nil {
		return nil, err
	}

	var creds Credentials
	if err := json.Unmarshal(raw, &creds); err != nil {
		return nil, err
	}

	return &creds, nil
}

// ClearCredentials remove o ficheiro encriptado do cofre.
func ClearCredentials() error {
	mu.Lock()
	defer mu.Unlock()

	_ = os.Remove(vaultPath())
	return nil
}
