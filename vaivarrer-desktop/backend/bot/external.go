//go:build !bundled

package bot

import "vaivarrer-desktop/backend/paths"

func prepareEngine() {}
func enginePath() (string, error) {
	p := paths.BotExecutablePath()
	return p, probeEngine(p)
}
