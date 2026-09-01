package vault

import (
	"testing"
)

func TestVaultSaveLoadClear(t *testing.T) {
	testRefresh := "test-refresh-token-xyz-123"
	testLicense := "test-license-key-456"

	err := SaveCredentials(testRefresh, testLicense)
	if err != nil {
		t.Fatalf("SaveCredentials failed: %v", err)
	}

	creds, err := LoadCredentials()
	if err != nil {
		t.Fatalf("LoadCredentials failed: %v", err)
	}

	if creds.RefreshToken != testRefresh {
		t.Errorf("expected refreshToken %q, got %q", testRefresh, creds.RefreshToken)
	}
	if creds.LicenseKey != testLicense {
		t.Errorf("expected licenseKey %q, got %q", testLicense, creds.LicenseKey)
	}

	err = ClearCredentials()
	if err != nil {
		t.Fatalf("ClearCredentials failed: %v", err)
	}

	_, err = LoadCredentials()
	if err == nil {
		t.Errorf("expected error loading cleared credentials, got nil")
	}
}
