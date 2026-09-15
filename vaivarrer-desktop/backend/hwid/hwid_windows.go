//go:build windows

package hwid

import (
	"strings"
	"sync"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
	"golang.org/x/sys/windows/registry"
)

var (
	cachedHWID string
	hwidOnce   sync.Once
)

// GetHWID returns the native machine UUID via WMI (Win32_ComputerSystemProduct.UUID)
// with fallback to Registry MachineGuid. It executes in milliseconds with zero subprocesses.
func GetHWID() string {
	hwidOnce.Do(func() {
		id := queryWmiUUID()
		if isValidHWID(id) {
			cachedHWID = id
			return
		}

		id = queryRegistryMachineGuid()
		if isValidHWID(id) {
			cachedHWID = id
			return
		}

		cachedHWID = "desktop-unknown"
	})

	return cachedHWID
}

func isValidHWID(s string) bool {
	s = strings.TrimSpace(s)
	lower := strings.ToLower(s)
	if s == "" || lower == "none" || strings.Contains(lower, "o.e.m.") || lower == "desktop-unknown" || lower == "ffffffff-ffff-ffff-ffff-ffffffffffff" {
		return false
	}
	return len(s) >= 8
}

func queryWmiUUID() string {
	if err := ole.CoInitialize(0); err != nil {
		return ""
	}
	defer ole.CoUninitialize()

	unknown, err := oleutil.CreateObject("WbemScripting.SWbemLocator")
	if err != nil {
		return ""
	}
	defer unknown.Release()

	wmi, err := unknown.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return ""
	}
	defer wmi.Release()

	serviceRaw, err := oleutil.CallMethod(wmi, "ConnectServer")
	if err != nil {
		return ""
	}
	service := serviceRaw.ToIDispatch()
	defer service.Release()

	resultRaw, err := oleutil.CallMethod(service, "ExecQuery", "SELECT UUID FROM Win32_ComputerSystemProduct")
	if err != nil {
		return ""
	}
	result := resultRaw.ToIDispatch()
	defer result.Release()

	itemRaw, err := oleutil.CallMethod(result, "ItemIndex", 0)
	if err != nil {
		return ""
	}
	item := itemRaw.ToIDispatch()
	defer item.Release()

	uuidRaw, err := oleutil.GetProperty(item, "UUID")
	if err != nil {
		return ""
	}
	return strings.TrimSpace(uuidRaw.ToString())
}

func queryRegistryMachineGuid() string {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\Microsoft\Cryptography`, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	val, _, err := k.GetStringValue("MachineGuid")
	if err != nil {
		return ""
	}
	return strings.TrimSpace(val)
}
