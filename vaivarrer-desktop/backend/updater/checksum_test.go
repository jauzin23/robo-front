package updater

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestInvalidChecksum(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "damaged") }))
	defer server.Close()
	provider := VaiVarrerAPIProvider{BaseURL: server.URL}
	err := provider.Download(context.Background(), &ReleaseInfo{Assets: []ReleaseAsset{{Name: "vaivarrer-windows-amd64.exe", Size: 7}}}, io.Discard, nil)
	if err == nil {
		t.Fatal("accepted invalid checksum")
	}
}
