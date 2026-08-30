package paths

import (
	"errors"
	"os"
	"path/filepath"
)

// FindBundleDir attempts to locate the app's bundle directory.
// In dev it will typically be <repo>/desktop-wails/vaivarrer-desktop/bundle.
// In production it may live alongside the executable (depending on packaging).
func FindBundleDir() (string, error) {
	candidates := []string{}

	if wd, err := os.Getwd(); err == nil {
		candidates = append(candidates, filepath.Join(wd, "bundle"))
		candidates = append(candidates, filepath.Join(wd, "..", "bundle"))
		candidates = append(candidates, filepath.Join(wd, "..", "..", "bundle"))
	}

	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		candidates = append(candidates, filepath.Join(exeDir, "bundle"))
		candidates = append(candidates, filepath.Join(exeDir, "..", "bundle"))
		candidates = append(candidates, filepath.Join(exeDir, "..", "..", "bundle"))
	}

	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && st.IsDir() {
			return c, nil
		}
	}

	return "", errors.New("bundle directory not found; expected a 'bundle' folder near the app")
}
// AppHomeDir returns the path to the app's home directory in the user's AppData.
func AppHomeDir() string {
	appData := os.Getenv("LOCALAPPDATA")
	if appData == "" {
		home, _ := os.UserHomeDir()
		appData = filepath.Join(home, "AppData", "Local")
	}
	dir := filepath.Join(appData, "VaiVarrer")
	_ = os.MkdirAll(dir, 0755)
	return dir
}

// BotExecutablePath returns the path to the universal Python bot (compiled with Nuitka).
func BotExecutablePath() string {
	if exe, err := os.Executable(); err == nil {
		candidate := filepath.Join(filepath.Dir(exe), "vaivarrer-bot.exe")
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	if bd, err := FindBundleDir(); err == nil {
		candidate := filepath.Join(bd, "bot", "vaivarrer-bot.exe")
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	return "vaivarrer-bot.exe"
}
