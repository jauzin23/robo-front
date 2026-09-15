//go:build !windows

package hwid

func GetHWID() string {
	return "dev-unsupported"
}
