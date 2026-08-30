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

type Config struct {
	SelectedServerId string               `json:"selectedServerId"`
	DownloadedBots   map[string]BotConfig `json:"downloadedBots"` // serverId -> BotConfig
}

type Service struct {
	mu   sync.RWMutex
	data Config
}

func New() *Service {
	s := &Service{
		data: Config{
			DownloadedBots: make(map[string]BotConfig),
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
