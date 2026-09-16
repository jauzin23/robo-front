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

// BotExecutablePath returns the path to the universal Python bot.
func BotExecutablePath() string {
	candidates := []string{}

	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		candidates = append(candidates,
			filepath.Join(exeDir, "vaivarrer-bot.exe"),
			filepath.Join(exeDir, "bin", "vaivarrer-bot.exe"),
			filepath.Join(exeDir, "bin", "vaivarrer-bot", "vaivarrer-bot.exe"),
			filepath.Join(exeDir, "..", "backend", "bot", "bin", "vaivarrer-bot", "vaivarrer-bot.exe"),
			filepath.Join(exeDir, "..", "backend", "bot", "bin", "vaivarrer-bot.exe"),
			filepath.Join(exeDir, "..", "..", "backend", "bot", "bin", "vaivarrer-bot", "vaivarrer-bot.exe"),
			filepath.Join(exeDir, "..", "..", "backend", "bot", "bin", "vaivarrer-bot.exe"),
		)
	}

	if wd, err := os.Getwd(); err == nil {
		candidates = append(candidates,
			filepath.Join(wd, "backend", "bot", "bin", "vaivarrer-bot", "vaivarrer-bot.exe"),
			filepath.Join(wd, "backend", "bot", "bin", "vaivarrer-bot.exe"),
			filepath.Join(wd, "..", "backend", "bot", "bin", "vaivarrer-bot", "vaivarrer-bot.exe"),
			filepath.Join(wd, "..", "backend", "bot", "bin", "vaivarrer-bot.exe"),
			filepath.Join(wd, "vaivarrer-bot.exe"),
		)
	}

	candidates = append(candidates,
		filepath.Join(AppHomeDir(), "bin", "vaivarrer-bot.exe"),
		filepath.Join(AppHomeDir(), "bin", "vaivarrer-core.exe"),
	)

	if bd, err := FindBundleDir(); err == nil {
		candidates = append(candidates, filepath.Join(bd, "bot", "vaivarrer-bot.exe"))
	}

	for _, c := range candidates {
		if fi, err := os.Stat(c); err == nil && fi.Size() > 1024 {
			return c
		}
	}

	return "vaivarrer-bot.exe"
}

