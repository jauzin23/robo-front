package updater

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestVaiVarrerAPIProvider_CheckAndDownload(t *testing.T) {
	fakeBinaryContent := []byte("fake-vaivarrer-binary-content-v1.1.0")

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/updates/check":
			current := r.URL.Query().Get("current")
			if current == "1.1.0" {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			info := ReleaseInfo{
				Version:   "v1.1.0",
				Name:      "VaiVarrer v1.1.0",
				Body:      "Notas de versão de teste",
				Published: "2026-09-10T00:00:00Z",
				Assets: []ReleaseAsset{
					{
						ID:                 1,
						Name:               "vaivarrer-setup.exe",
						Size:               2048,
						URL:                "/updates/download?filename=vaivarrer-setup.exe",
						BrowserDownloadURL: "https://example.com/setup.exe",
					},
					{
						ID:                 2,
						Name:               "vaivarrer-windows-amd64.exe",
						Size:               int64(len(fakeBinaryContent)),
						URL:                "/updates/download?filename=vaivarrer-windows-amd64.exe",
						BrowserDownloadURL: "https://example.com/vaivarrer-windows-amd64.exe",
					},
				},
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(info)

		case "/updates/sha256":
			fmt.Fprintf(w, "%x  vaivarrer-windows-amd64.exe\n", sha256.Sum256(fakeBinaryContent))
		case "/updates/download":
			filename := r.URL.Query().Get("filename")
			if filename != "vaivarrer-windows-amd64.exe" {
				http.Error(w, "not found", http.StatusNotFound)
				return
			}
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set("Content-Length", fmt.Sprintf("%d", len(fakeBinaryContent)))
			_, _ = w.Write(fakeBinaryContent)

		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	provider := &VaiVarrerAPIProvider{
		BaseURL:    server.URL,
		HTTPClient: server.Client(),
	}

	// 1. Check for update when outdated
	rel, err := provider.Check(context.Background(), "1.0.0")
	if err != nil {
		t.Fatalf("provider.Check failed: %v", err)
	}
	if rel == nil {
		t.Fatalf("expected release, got nil")
	}
	if rel.Version != "v1.1.0" {
		t.Errorf("expected version v1.1.0, got %s", rel.Version)
	}
	if len(rel.Assets) == 0 || rel.Assets[0].Name != "vaivarrer-windows-amd64.exe" {
		t.Errorf("expected asset vaivarrer-windows-amd64.exe, got %+v", rel.Assets)
	}

	// 2. Download and verify progress tracking
	var downloadedBuf bytes.Buffer
	progressCalls := 0
	var lastWritten int64

	err = provider.Download(context.Background(), rel, &downloadedBuf, func(written, total int64) {
		progressCalls++
		lastWritten = written
		if total != int64(len(fakeBinaryContent)) {
			t.Errorf("expected total %d, got %d", len(fakeBinaryContent), total)
		}
	})
	if err != nil {
		t.Fatalf("provider.Download failed: %v", err)
	}

	if !bytes.Equal(downloadedBuf.Bytes(), fakeBinaryContent) {
		t.Errorf("downloaded content mismatch")
	}
	if progressCalls == 0 {
		t.Errorf("expected progress callbacks, got 0")
	}
	if lastWritten != int64(len(fakeBinaryContent)) {
		t.Errorf("expected lastWritten %d, got %d", len(fakeBinaryContent), lastWritten)
	}

	// 3. Check for update when already at latest
	relUpToDate, err := provider.Check(context.Background(), "1.1.0")
	if err != nil {
		t.Fatalf("provider.Check for up-to-date version failed: %v", err)
	}
	if relUpToDate != nil {
		t.Errorf("expected nil release for up-to-date version, got %v", relUpToDate)
	}
}

func TestVaiVarrerAPIProvider_FallbackExecutable(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		info := ReleaseInfo{
			Version: "v2.0.0",
			Assets: []ReleaseAsset{
				{
					Name: "vaivarrer-setup-2.0.0.exe",
					Size: 5000,
				},
				{
					Name: "vaivarrer.exe", // Fallback binary
					Size: 3000,
				},
			},
		}
		_ = json.NewEncoder(w).Encode(info)
	}))
	defer server.Close()

	provider := &VaiVarrerAPIProvider{
		BaseURL:    server.URL,
		HTTPClient: server.Client(),
	}

	rel, err := provider.Check(context.Background(), "1.0.0")
	if err != nil {
		t.Fatalf("Check failed: %v", err)
	}
	if rel == nil || len(rel.Assets) == 0 || rel.Assets[0].Name != "vaivarrer.exe" {
		t.Errorf("expected fallback to vaivarrer.exe, got %v", rel)
	}
}
