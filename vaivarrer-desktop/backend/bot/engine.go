package bot

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

func probeEngine(p string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, p, "--engine-check")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.Output()
	if err != nil || !bytes.Contains(out, []byte("VV_ENGINE_PROTOCOL=2")) {
		return fmt.Errorf("motor incompatível ou incompleto (%v)", err)
	}
	return nil
}
func CheckEngine() error { _, err := enginePath(); return err }
func (s *Service) ensureExecutable() (string, error) {
	s.emit("bot:log", "[LOADING] A verificar a versão e dependências do motor…")
	return enginePath()
}

func installEngine(root string, data []byte, probe func(string) error) (string, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", err
	}
	target := filepath.Join(root, fmt.Sprintf("%x", sha256.Sum256(data)))
	const name = "vaivarrer-bot.exe"
	exe := filepath.Join(target, name)
	if verifyTree(z, target) == nil {
		return exe, nil
	}
	if err = os.MkdirAll(root, 0700); err != nil {
		return "", err
	}
	stage, err := os.MkdirTemp(root, "staging-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(stage)
	for _, f := range z.File {
		if !filepath.IsLocal(f.Name) || !f.Mode().IsRegular() {
			return "", fmt.Errorf("entrada inválida: %s", f.Name)
		}
		path := filepath.Join(stage, f.Name)
		if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return "", err
		}
		if err = extractFile(f, path); err != nil {
			return "", err
		}
	}
	if err = verifyTree(z, stage); err != nil {
		return "", err
	}
	if err = probe(filepath.Join(stage, name)); err != nil {
		return "", err
	}
	// A broken cache is moved only after successful validation. Older versions stay intact.
	backup := stage + ".damaged"
	moved := os.Rename(target, backup) == nil
	if err = os.Rename(stage, target); err != nil {
		if moved {
			_ = os.Rename(backup, target)
		}
		return "", err
	}
	if moved {
		_ = os.RemoveAll(backup)
	}
	return exe, nil
}
func extractFile(f *zip.File, path string) error {
	r, err := f.Open()
	if err != nil {
		return err
	}
	defer r.Close()
	w, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if err != nil {
		return err
	}
	_, err = io.Copy(w, r)
	closeErr := w.Close()
	if err != nil {
		return err
	}
	return closeErr
}
func verifyTree(z *zip.Reader, root string) error {
	for _, f := range z.File {
		if !filepath.IsLocal(f.Name) {
			return fmt.Errorf("invalid path")
		}
		path := filepath.Join(root, f.Name)
		st, err := os.Lstat(path)
		if err != nil {
			return err
		}
		if !st.Mode().IsRegular() || uint64(st.Size()) != f.UncompressedSize64 {
			return fmt.Errorf("invalid size")
		}
		disk, err := os.Open(path)
		if err != nil {
			return err
		}
		h := sha256.New()
		_, err = io.Copy(h, disk)
		disk.Close()
		if err != nil {
			return err
		}
		expected, err := f.Open()
		if err != nil {
			return err
		}
		original := sha256.New()
		_, err = io.Copy(original, expected)
		expected.Close()
		if err != nil || !bytes.Equal(original.Sum(nil), h.Sum(nil)) {
			return fmt.Errorf("invalid file: %s", f.Name)
		}
	}
	return nil
}
