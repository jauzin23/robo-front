package auth

import (
	"testing"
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
