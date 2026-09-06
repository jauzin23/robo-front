package bot

import (
	_ "embed"
)

// embeddedBot contém o binário do bot compilado via PyInstaller embutido diretamente no executável Go.
//go:embed bin/vaivarrer-bot.exe
var embeddedBot []byte

