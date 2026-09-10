package updater

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"

	wailsupdater "github.com/wailsapp/wails/v3/pkg/updater"
)

// simulateWindowsReplaceTarget implements the exact Windows atomic binary swap logic used by Wails v3
func simulateWindowsReplaceTarget(target, newPath string) error {
	if err := os.RemoveAll(target); err == nil {
		sweepTestRenameAsides(target)
		return os.Rename(newPath, target)
	}
	aside := fmt.Sprintf("%s.old.%d", target, time.Now().UnixNano())
	if err := os.Rename(target, aside); err != nil {
		return fmt.Errorf("rename-aside %s -> %s: %w", target, aside, err)
	}
	if err := os.Rename(newPath, target); err != nil {
		_ = os.Rename(aside, target)
		return err
	}
	_ = os.Remove(aside)
	sweepTestRenameAsides(target)
	return nil
}

func sweepTestRenameAsides(target string) {
	matches, err := filepath.Glob(target + ".old.*")
	if err != nil {
		return
	}
	for _, m := range matches {
		_ = os.Remove(m)
	}
}

func TestUpdater_EndToEndBinarySwap(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "vaivarrer-updater-test-*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	// Create initial dummy application binary
	currentExe := filepath.Join(tempDir, "vaivarrer.exe")
	v1Content := []byte("VAIVARRER_BINARY_VERSION_1.0.0")
	if err := os.WriteFile(currentExe, v1Content, 0755); err != nil {
		t.Fatalf("failed to write currentExe: %v", err)
	}

	// Create mock updated binary
	v2Content := []byte("VAIVARRER_BINARY_VERSION_2.0.0_UPDATED_PAYLOAD")
	v2Hash := sha256.Sum256(v2Content)
	v2HashHex := hex.EncodeToString(v2Hash[:])

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/updates/check":
			w.Header().Set("Content-Type", "application/json")
			_, _ = fmt.Fprintf(w, `{"version":"v2.0.0","name":"VaiVarrer v2.0.0","assets":[{"id":10,"name":"vaivarrer-windows-amd64.exe","size":%d}]}`, len(v2Content))

		case "/updates/sha256":
			w.Header().Set("Content-Type", "text/plain")
			_, _ = fmt.Fprintf(w, "%s  vaivarrer-windows-amd64.exe\n", v2HashHex)

		case "/updates/download":
			w.Header().Set("Content-Type", "application/octet-stream")
			_, _ = w.Write(v2Content)

		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	provider := &VaiVarrerAPIProvider{
		BaseURL:    server.URL,
		HTTPClient: server.Client(),
	}

	// 1. Check for update
	rel, err := provider.Check(t.Context(), wailsupdater.CheckRequest{
		CurrentVersion: "1.0.0",
		Platform:       "windows",
		Arch:           "amd64",
	})
	if err != nil {
		t.Fatalf("Check failed: %v", err)
	}
	if rel == nil {
		t.Fatalf("expected release, got nil")
	}
	if rel.Version != "2.0.0" {
		t.Errorf("expected version 2.0.0, got %s", rel.Version)
	}

	// 2. Download into temp file
	downloadedFile := filepath.Join(tempDir, "downloaded-update.tmp")
	f, err := os.Create(downloadedFile)
	if err != nil {
		t.Fatalf("failed to create temp download file: %v", err)
	}

	err = provider.Download(t.Context(), rel, f, nil)
	f.Close()
	if err != nil {
		t.Fatalf("Download failed: %v", err)
	}

	// 3. Verify SHA256 of downloaded file matches provider verification
	data, err := os.ReadFile(downloadedFile)
	if err != nil {
		t.Fatalf("failed to read downloaded file: %v", err)
	}
	actualHash := sha256.Sum256(data)
	if hex.EncodeToString(actualHash[:]) != v2HashHex {
		t.Fatalf("hash mismatch: expected %s, got %s", v2HashHex, hex.EncodeToString(actualHash[:]))
	}

	// 4. Test atomic binary replacement while simulating an open file handle
	// On Windows, open the file with FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE
	ptr, err := syscall.UTF16PtrFromString(currentExe)
	if err != nil {
		t.Fatalf("failed UTF16PtrFromString: %v", err)
	}
	h, err := syscall.CreateFile(ptr, syscall.GENERIC_READ, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE, nil, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		t.Fatalf("failed to open file handle: %v", err)
	}

	// Swap files while handle is open
	err = simulateWindowsReplaceTarget(currentExe, downloadedFile)
	// Close handle after swap
	syscall.CloseHandle(h)

	if err != nil {
		t.Fatalf("simulateWindowsReplaceTarget failed: %v", err)
	}

	// 5. Verify the target file now contains the updated v2Content
	finalContent, err := os.ReadFile(currentExe)
	if err != nil {
		t.Fatalf("failed to read replaced target: %v", err)
	}
	if string(finalContent) != string(v2Content) {
		t.Fatalf("replacement failed! expected %q, got %q", string(v2Content), string(finalContent))
	}
}
