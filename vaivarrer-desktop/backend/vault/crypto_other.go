//go:build !windows

package vault

func encrypt(data []byte) ([]byte, error) {
	return data, nil
}

func decrypt(data []byte) ([]byte, error) {
	return data, nil
}
