package bot

import (
	"archive/zip"
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestUpgradeIncludesEngine(t *testing.T) {
	root := t.TempDir()
	legacy := filepath.Join(root, "vaivarrer-bot.exe")
	os.WriteFile(legacy, []byte("old"), 0600)
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for _, n := range []string{"vaivarrer-bot.exe", "_internal/runtime.dll"} {
		w, _ := z.Create(n)
		w.Write([]byte("v121"))
	}
	z.Close()
	check := func(exe string) error {
		v, e := os.ReadFile(filepath.Join(filepath.Dir(exe), "_internal", "runtime.dll"))
		if e != nil || string(v) != "v121" {
			return errors.New("runtime")
		}
		return nil
	}
	if _, err := installEngine(root, buf.Bytes(), func(string) error { return errors.New("interrupted") }); err == nil {
		t.Fatal("activated incomplete package")
	}
	exe, err := installEngine(root, buf.Bytes(), check)
	if err != nil {
		t.Fatal(err)
	}
	os.Remove(filepath.Join(filepath.Dir(exe), "_internal", "runtime.dll"))
	repaired, err := installEngine(root, buf.Bytes(), check)
	if err != nil || check(repaired) != nil {
		t.Fatal("no repair", err)
	}
	if v, _ := os.ReadFile(legacy); string(v) != "old" {
		t.Fatal("legacy modified")
	}
}
