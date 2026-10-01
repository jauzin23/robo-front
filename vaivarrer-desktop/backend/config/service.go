package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"vaivarrer-desktop/backend/paths"
)

type BotConfig struct {
	Version string `json:"version"`
	Path    string `json:"path"`
}

type UserSettings struct {
	CameraSensitivity string `json:"cameraSensitivity"` // "slow", "normal", "fast"
	PauseOnAltTab     bool   `json:"pauseOnAltTab"`     // true
	EmergencyKey      string `json:"emergencyKey"`      // "Q"
	GoalType          string `json:"goalType"`          // "none", "complete", "stop_at_one", "count", "remaining", "time"
	GoalValue         int    `json:"goalValue"`         // meta numérica (ex: 50 cócós ou parar em X)
	GoalTime          string `json:"goalTime"`          // hora no formato 24h "HH:mm" (ex: "02:00")
	GoalAction        string `json:"goalAction"`        // "f8_quit", "shutdown_pc", "lock_windows", "stop_agent"
	NotifyDiscord     bool   `json:"notifyDiscord"`     // enviar printscreen e resumo por DM
}

func DefaultSettings() UserSettings {
	return UserSettings{
		CameraSensitivity: "normal",
		PauseOnAltTab:     true,
		EmergencyKey:      "Q",
		GoalType:          "complete",
		GoalValue:         0,
		GoalTime:          "02:00",
		GoalAction:        "f8_quit",
		NotifyDiscord:     true,
	}
}

type Config struct {
	SelectedServerId string               `json:"selectedServerId"`
	DownloadedBots   map[string]BotConfig `json:"downloadedBots"` // serverId -> BotConfig
	Settings         UserSettings         `json:"settings"`
}

type Service struct {
	mu   sync.RWMutex
	data Config
}

func New() *Service {
	s := &Service{
		data: Config{
			DownloadedBots: make(map[string]BotConfig),
			Settings:       DefaultSettings(),
		},
	}
	s.load()
	return s
}

func (s *Service) configPath() string {
	return filepath.Join(paths.AppHomeDir(), "config.json")
}

func (s *Service) load() {
	s.mu.Lock()
	defer s.mu.Unlock()

	f, err := os.Open(s.configPath())
	if err != nil {
		return
	}
	defer f.Close()

	_ = json.NewDecoder(f).Decode(&s.data)
	if s.data.DownloadedBots == nil {
		s.data.DownloadedBots = make(map[string]BotConfig)
	}
	if s.data.Settings.CameraSensitivity == "" {
		s.data.Settings = DefaultSettings()
	}
	if s.data.Settings.GoalType == "" {
		s.data.Settings.GoalType = "complete"
	}
	if s.data.Settings.GoalTime == "" {
		s.data.Settings.GoalTime = "02:00"
	}
	if s.data.Settings.GoalAction == "" || s.data.Settings.GoalAction == "close_game" || s.data.Settings.GoalAction == "suspend_pc" {
		s.data.Settings.GoalAction = "f8_quit"
	}
}

func (s *Service) save() {
	b, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return
	}
	_ = os.WriteFile(s.configPath(), b, 0644)
}

func (s *Service) GetConfig() Config {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.data
}

func (s *Service) SetSelectedServer(serverId string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.SelectedServerId = serverId
	s.save()
}

func (s *Service) UpdateDownloadedBot(serverId string, version string, path string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.DownloadedBots[serverId] = BotConfig{
		Version: version,
		Path:    path,
	}
	s.save()
}

func (s *Service) RemoveDownloadedBot(serverId string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.data.DownloadedBots, serverId)
	s.save()
}

func (s *Service) GetSettings() UserSettings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.data.Settings.CameraSensitivity == "" {
		return DefaultSettings()
	}
	return s.data.Settings
}

func (s *Service) UpdateSettings(settings UserSettings) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if settings.CameraSensitivity == "" {
		settings.CameraSensitivity = "normal"
	}
	if settings.EmergencyKey == "" {
		settings.EmergencyKey = "Q"
	}
	if settings.GoalType == "" {
		settings.GoalType = "complete"
	}
	if settings.GoalTime == "" {
		settings.GoalTime = "02:00"
	}
	if settings.GoalAction == "" || settings.GoalAction == "close_game" || settings.GoalAction == "suspend_pc" {
		settings.GoalAction = "f8_quit"
	}
	s.data.Settings = settings
	s.save()
}

func (s *Service) ResetSettings() UserSettings {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Settings = DefaultSettings()
	s.save()
	return s.data.Settings
}
