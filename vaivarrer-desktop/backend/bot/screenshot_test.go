package bot

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestHandleTakeScreenshotSuccessAndTokenRefresh(t *testing.T) {
	var attempts atomic.Int32
	var receivedPayload map[string]any
	var receivedAuth string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/cliente/sessoes/sess-1/screenshot" {
			t.Errorf("unexpected path: %s", r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
			return
		}
		n := attempts.Add(1)
		if n == 1 && r.Header.Get("Authorization") == "Bearer expired-token" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		receivedAuth = r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&receivedPayload)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true,"delivered":true}`))
	}))
	defer srv.Close()

	svc := &Service{
		targetHwnd:  12345,
		accessToken: "expired-token",
		captureFunc: func(hwnd uintptr, maxWidth int, quality int) (string, int, int, error) {
			if hwnd != 12345 {
				return "", 0, 0, fmt.Errorf("wrong hwnd: %d", hwnd)
			}
			return "ZmFrZS1qcGVn", 1280, 720, nil
		},
		RefreshAccessToken: func() (string, error) {
			return "fresh-token", nil
		},
	}

	svc.handleTakeScreenshot("req-123", "sess-1", srv.URL, "expired-token")

	if attempts.Load() != 2 {
		t.Fatalf("expected 2 attempts (401 + retry), got %d", attempts.Load())
	}
	if receivedAuth != "Bearer fresh-token" {
		t.Fatalf("expected fresh-token, got %q", receivedAuth)
	}
	if receivedPayload["requestId"] != "req-123" {
		t.Fatalf("unexpected requestId: %v", receivedPayload["requestId"])
	}
	if receivedPayload["screenshot_b64"] != "ZmFrZS1qcGVn" {
		t.Fatalf("unexpected screenshot_b64: %v", receivedPayload["screenshot_b64"])
	}
	if receivedPayload["source"] != "go_native" {
		t.Fatalf("expected source go_native, got %v", receivedPayload["source"])
	}
}

func TestHandleTakeScreenshotReportsCaptureError(t *testing.T) {
	var receivedPayload map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&receivedPayload)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	svc := &Service{
		targetHwnd:  0,
		accessToken: "valid-token",
		captureFunc: func(hwnd uintptr, maxWidth int, quality int) (string, int, int, error) {
			return "", 0, 0, fmt.Errorf("janela do jogo está minimizada")
		},
	}

	svc.handleTakeScreenshot("req-err", "sess-2", srv.URL, "valid-token")

	if receivedPayload["requestId"] != "req-err" {
		t.Fatalf("unexpected requestId: %v", receivedPayload["requestId"])
	}
	if receivedPayload["error"] != "janela do jogo está minimizada" {
		t.Fatalf("unexpected error payload: %v", receivedPayload["error"])
	}
}

func TestListenSessionCommandsWatchdogAndRefresh(t *testing.T) {
	var sseConnections atomic.Int32
	screenshotUploaded := make(chan map[string]any, 1)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/cliente/sessoes/sess-sse/screenshot" {
			var payload map[string]any
			_ = json.NewDecoder(r.Body).Decode(&payload)
			screenshotUploaded <- payload
			w.WriteHeader(http.StatusOK)
			return
		}
		if r.URL.Path != "/cliente/sessoes/sess-sse/commands" {
			w.WriteHeader(http.StatusNotFound)
			return
		}

		connNum := sseConnections.Add(1)
		// 1ª ligação: devolve 401 para validar renovação automática
		if connNum == 1 {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}

		flusher, _ := w.(http.Flusher)
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		_, _ = fmt.Fprintf(w, "data: {\"type\":\"CONNECTED\"}\n\n")
		if flusher != nil {
			flusher.Flush()
		}

		// 2ª ligação: fica silenciosa para validar o watchdog de silêncio
		if connNum == 2 {
			<-r.Context().Done()
			return
		}

		// 3ª ligação (após reconexão por silêncio): envia TAKE_SCREENSHOT
		_, _ = fmt.Fprintf(w, "data: {\"type\":\"TAKE_SCREENSHOT\",\"requestId\":\"req-after-reconnect\"}\n\n")
		if flusher != nil {
			flusher.Flush()
		}
		<-r.Context().Done()
	}))
	defer srv.Close()

	svc := &Service{
		targetHwnd:     999,
		accessToken:    "old-token",
		sseIdleTimeout: 120 * time.Millisecond,
		RefreshAccessToken: func() (string, error) {
			return "renewed-token", nil
		},
		captureFunc: func(hwnd uintptr, maxWidth int, quality int) (string, int, int, error) {
			return "aW1n", 640, 360, nil
		},
	}

	stopChan := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		svc.listenSessionCommands("sess-sse", srv.URL, "old-token", stopChan)
	}()

	select {
	case payload := <-screenshotUploaded:
		if payload["requestId"] != "req-after-reconnect" {
			t.Fatalf("unexpected requestId: %v", payload["requestId"])
		}
		if payload["source"] != "go_native" {
			t.Fatalf("expected go_native, got %v", payload["source"])
		}
	case <-time.After(5 * time.Second):
		t.Fatalf("timed out waiting for SSE refresh + watchdog reconnect + screenshot upload (conns=%d)", sseConnections.Load())
	}

	close(stopChan)
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("listenSessionCommands did not stop cleanly")
	}
}

func TestCaptureWindowJPEGZeroHwnd(t *testing.T) {
	if _, _, _, err := captureWindowJPEG(0, 1280, 65); err == nil {
		t.Fatal("expected error for zero hwnd")
	}
}
