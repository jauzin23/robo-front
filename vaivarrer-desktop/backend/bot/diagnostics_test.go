package bot

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestDiagnosticsRedaction(t *testing.T) {
	v := sanitize(map[string]any{"token": "secret", "raw_text": "secret", "code": "secret", "remaining": 42, "reason": "secret"})
	if len(v) != 1 || v["remaining"] != 42 {
		t.Fatal(v)
	}
}
func TestDiagnosticsRotation(t *testing.T) {
	root := t.TempDir()
	d := openDiagnostics(root, "../../wrong", 1, func() { t.Error("disk") })
	for range 4 {
		d.record(measurement{Event: "OCR"})
	}
	d.close()
	paths, _ := filepath.Glob(filepath.Join(root, "*", "*", "events-*"))
	if len(paths) != 4 {
		t.Fatal(paths)
	}
	v, _ := os.ReadFile(paths[0])
	if !strings.Contains(string(v), "OCR") {
		t.Fatal(string(v))
	}
	pruneLogs(root, time.Now().Add(8*24*time.Hour), 200<<20)
	if _, err := os.Stat(paths[0]); !os.IsNotExist(err) {
		t.Fatal(err)
	}
}
func TestDiagnosticsDiskFull(t *testing.T) {
	path := filepath.Join(t.TempDir(), "file")
	os.WriteFile(path, nil, 0600)
	warned := false
	d := openDiagnostics(path, "", 100, func() { warned = true })
	for range 2000 {
		d.record(measurement{Event: "OCR"})
	}
	d.close()
	if !warned {
		t.Fatal("missing error")
	}
}
