package auth

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestAuthServiceSession(t *testing.T) {
	s := New()

	hwid := s.GetHWID()
	if hwid == "" {
		t.Errorf("GetHWID returned empty string")
	}

	testRefresh := "refresh-token-test-123"
	testLic := "license-key-test-456"

	err := s.SaveSession(testRefresh, testLic)
	if err != nil {
		t.Fatalf("SaveSession failed: %v", err)
	}

	savedLic := s.GetSavedLicenseKey()
	if savedLic != testLic {
		t.Errorf("expected saved license key %q, got %q", testLic, savedLic)
	}

	err = s.ClearSession()
	if err != nil {
		t.Fatalf("ClearSession failed: %v", err)
	}

	if s.GetSavedLicenseKey() != "" {
		t.Errorf("expected empty saved license key after clear, got %q", s.GetSavedLicenseKey())
	}
}

func TestSilentLoginDoesNotWipeOn500(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":"internal database error"}`))
	}))
	defer server.Close()

	s := New()
	s.SetAPIBaseURL(server.URL)
	_ = s.SaveSession("valid-refresh-token", "valid-license")

	_, err := s.SilentLogin()
	if err == nil {
		t.Fatalf("expected error on 500, got nil")
	}

	// Credenciais no cofre e em memória NÃO devem ser apagadas após erro 500
	if s.GetSavedLicenseKey() != "valid-license" {
		t.Errorf("expected license key to be preserved after 500, got %q", s.GetSavedLicenseKey())
	}
	_ = s.ClearSession()
}

func TestSilentLoginWipesOn401(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"Refresh inválido"}`))
	}))
	defer server.Close()

	s := New()
	s.SetAPIBaseURL(server.URL)
	_ = s.SaveSession("invalid-refresh-token", "valid-license")

	_, err := s.SilentLogin()
	if err == nil {
		t.Fatalf("expected error on 401, got nil")
	}

	// Em caso de 401 definitivo, as credenciais devem ser limpas
	if s.GetSavedLicenseKey() != "" {
		t.Errorf("expected license key to be cleared after 401, got %q", s.GetSavedLicenseKey())
	}
}

func TestSilentLoginConcurrency(t *testing.T) {
	var requestCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestCount, 1)
		time.Sleep(30 * time.Millisecond) // simular latência de rede
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"accessToken":  "new-access-token",
			"refreshToken": "new-refresh-token",
		})
	}))
	defer server.Close()

	s := New()
	s.SetAPIBaseURL(server.URL)
	_ = s.SaveSession("initial-refresh", "initial-license")

	var wg sync.WaitGroup
	workers := 5
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			sess, err := s.SilentLogin()
			if err != nil {
				t.Errorf("concurrent SilentLogin failed: %v", err)
				return
			}
			if sess.AccessToken != "new-access-token" {
				t.Errorf("unexpected access token: %s", sess.AccessToken)
			}
		}()
	}
	wg.Wait()

	if s.GetAccessToken() != "new-access-token" {
		t.Errorf("expected active access token %q, got %q", "new-access-token", s.GetAccessToken())
	}
	_ = s.ClearSession()
}
