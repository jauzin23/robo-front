//go:build !windows

package bot

// ReleaseHeldKeys é no-op em sistemas não-Windows.
func ReleaseHeldKeys() {}
