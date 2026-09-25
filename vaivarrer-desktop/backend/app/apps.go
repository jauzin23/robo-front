//go:build windows

package app

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/png"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"syscall"
	"unsafe"
)

type InstalledApp struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Icon string `json:"icon"` // data:image/png;base64,...
}

var (
	shell32            = syscall.NewLazyDLL("shell32.dll")
	procSHGetFileInfoW = shell32.NewProc("SHGetFileInfoW")
	procDestroyIcon    = user32.NewProc("DestroyIcon")
	procGetIconInfo    = user32.NewProc("GetIconInfo")

	gdi32                  = syscall.NewLazyDLL("gdi32.dll")
	procGetObjectW         = gdi32.NewProc("GetObjectW")
	procCreateCompatibleDC = gdi32.NewProc("CreateCompatibleDC")
	procDeleteDC           = gdi32.NewProc("DeleteDC")
	procDeleteObject       = gdi32.NewProc("DeleteObject")
	procGetDIBits          = gdi32.NewProc("GetDIBits")

	commdlg32            = syscall.NewLazyDLL("commdlg32.dll")
	procGetOpenFileNameW = commdlg32.NewProc("GetOpenFileNameW")
)

type shFileInfoW struct {
	HIcon         uintptr
	IIcon         int32
	DwAttributes  uint32
	SzDisplayName [260]uint16
	SzTypeName    [80]uint16
}

type iconInfo struct {
	FIcon    int32
	XHotspot uint32
	YHotspot uint32
	HbmMask  uintptr
	HbmColor uintptr
}

type bitmap struct {
	BmType       int32
	BmWidth      int32
	BmHeight     int32
	BmWidthBytes int32
	BmPlanes     uint16
	BmBitsPixel  uint16
	BmBits       uintptr
}

type bitmapInfoHeader struct {
	BiSize          uint32
	BiWidth         int32
	BiHeight        int32
	BiPlanes        uint16
	BiBitCount      uint16
	BiCompression   uint32
	BiSizeImage     uint32
	BiXPelsPerMeter int32
	BiYPelsPerMeter int32
	BiClrUsed       uint32
	BiClrImportant  uint32
}

type openFileNameW struct {
	LStructSize       uint32
	HwndOwner         uintptr
	HInstance         uintptr
	LpstrFilter       *uint16
	LpstrCustomFilter *uint16
	NMaxCustFilter    uint32
	NFilterIndex      uint32
	LpstrFile         *uint16
	NMaxFile          uint32
	LpstrFileTitle    *uint16
	NMaxFileTitle     uint32
	LpstrInitialDir   *uint16
	LpstrTitle        *uint16
	Flags             uint32
	NFileOffset       uint16
	NFileExtension    uint16
	LpstrDefExt       *uint16
	LCustData         uintptr
	LpfnHook          uintptr
	LpTemplateName    *uint16
	PvReserved        uintptr
	DwReserved        uint32
	FlagsEx           uint32
}

var (
	appsCacheLock sync.RWMutex
	cachedApps    []InstalledApp
)

func extractIconBase64(filePath string) string {
	pathPtr, err := syscall.UTF16PtrFromString(filePath)
	if err != nil {
		return ""
	}

	var sfi shFileInfoW
	const shgfiIcon = 0x000000100
	const shgfiSmallIcon = 0x000000001
	ret, _, _ := procSHGetFileInfoW.Call(
		uintptr(unsafe.Pointer(pathPtr)),
		0,
		uintptr(unsafe.Pointer(&sfi)),
		uintptr(unsafe.Sizeof(sfi)),
		shgfiIcon|shgfiSmallIcon,
	)

	if ret == 0 || sfi.HIcon == 0 {
		return ""
	}
	defer procDestroyIcon.Call(sfi.HIcon)

	var ii iconInfo
	if ok, _, _ := procGetIconInfo.Call(sfi.HIcon, uintptr(unsafe.Pointer(&ii))); ok == 0 {
		return ""
	}
	if ii.HbmColor != 0 {
		defer procDeleteObject.Call(ii.HbmColor)
	}
	if ii.HbmMask != 0 {
		defer procDeleteObject.Call(ii.HbmMask)
	}

	if ii.HbmColor == 0 {
		return ""
	}

	var bm bitmap
	if ok, _, _ := procGetObjectW.Call(ii.HbmColor, uintptr(unsafe.Sizeof(bm)), uintptr(unsafe.Pointer(&bm))); ok == 0 {
		return ""
	}

	w := int(bm.BmWidth)
	h := int(bm.BmHeight)
	if w <= 0 || h <= 0 || w > 256 || h > 256 {
		return ""
	}

	hdc, _, _ := procCreateCompatibleDC.Call(0)
	if hdc == 0 {
		return ""
	}
	defer procDeleteDC.Call(hdc)

	var bih bitmapInfoHeader
	bih.BiSize = uint32(unsafe.Sizeof(bih))
	bih.BiWidth = int32(w)
	bih.BiHeight = -int32(h) // top-down
	bih.BiPlanes = 1
	bih.BiBitCount = 32
	bih.BiCompression = 0

	bufSize := w * h * 4
	rawPixels := make([]byte, bufSize)

	lines, _, _ := procGetDIBits.Call(
		hdc,
		ii.HbmColor,
		0,
		uintptr(h),
		uintptr(unsafe.Pointer(&rawPixels[0])),
		uintptr(unsafe.Pointer(&bih)),
		0,
	)
	if lines == 0 {
		return ""
	}

	img := image.NewRGBA(image.Rect(0, 0, w, h))
	hasVisibleAlpha := false
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			offset := (y*w + x) * 4
			b := rawPixels[offset]
			g := rawPixels[offset+1]
			r := rawPixels[offset+2]
			a := rawPixels[offset+3]
			if a > 0 {
				hasVisibleAlpha = true
			}
			imgPixOffset := (y*w + x) * 4
			img.Pix[imgPixOffset] = r
			img.Pix[imgPixOffset+1] = g
			img.Pix[imgPixOffset+2] = b
			img.Pix[imgPixOffset+3] = a
		}
	}

	if !hasVisibleAlpha {
		for i := 3; i < len(img.Pix); i += 4 {
			img.Pix[i] = 255
		}
	}

	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		return ""
	}

	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(out.Bytes())
}

func (s *Service) GetInstalledApps() []InstalledApp {
	appsCacheLock.RLock()
	if len(cachedApps) > 0 {
		res := make([]InstalledApp, len(cachedApps))
		copy(res, cachedApps)
		appsCacheLock.RUnlock()
		return res
	}
	appsCacheLock.RUnlock()

	foundMap := make(map[string]InstalledApp)

	addAppIfValid := func(name, path string) {
		cleanedPath := strings.TrimSpace(path)
		if cleanedPath == "" {
			return
		}
		if _, err := os.Stat(cleanedPath); err != nil {
			return
		}
		lowerName := strings.ToLower(name)
		for _, skip := range []string{"uninstall", "desinstalar", "help", "ajuda", "readme", "leia-me", "setup"} {
			if strings.Contains(lowerName, skip) {
				return
			}
		}
		if _, exists := foundMap[cleanedPath]; !exists {
			iconUri := extractIconBase64(cleanedPath)
			foundMap[cleanedPath] = InstalledApp{
				Name: name,
				Path: cleanedPath,
				Icon: iconUri,
			}
		}
	}

	scanDirShortcuts := func(dir string) {
		if _, err := os.Stat(dir); err != nil {
			return
		}
		_ = filepath.Walk(dir, func(p string, info os.FileInfo, err error) error {
			if err != nil || info == nil {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(p))
			if ext == ".lnk" || ext == ".exe" {
				baseName := strings.TrimSuffix(info.Name(), filepath.Ext(info.Name()))
				addAppIfValid(baseName, p)
			}
			return nil
		})
	}

	// 1. Menu Iniciar do utilizador e global
	if appData := os.Getenv("APPDATA"); appData != "" {
		scanDirShortcuts(filepath.Join(appData, "Microsoft", "Windows", "Start Menu", "Programs"))
	}
	if progData := os.Getenv("ProgramData"); progData != "" {
		scanDirShortcuts(filepath.Join(progData, "Microsoft", "Windows", "Start Menu", "Programs"))
	}

	// 2. Aplicações populares gamers / navegadores
	localAppData := os.Getenv("LOCALAPPDATA")
	appData := os.Getenv("APPDATA")
	progFiles := os.Getenv("ProgramFiles")
	progFilesX86 := os.Getenv("ProgramFiles(x86)")

	wellKnownCandidates := []struct {
		name string
		path string
	}{
		{"Spotify", filepath.Join(appData, "Spotify", "Spotify.exe")},
		{"Discord", filepath.Join(localAppData, "Discord", "Update.exe")},
		{"Steam", filepath.Join(progFilesX86, "Steam", "steam.exe")},
		{"Steam", filepath.Join(progFiles, "Steam", "steam.exe")},
		{"Medal", filepath.Join(localAppData, "Medal", "Medal.exe")},
		{"OBS Studio", filepath.Join(progFiles, "obs-studio", "bin", "64bit", "obs64.exe")},
		{"Google Chrome", filepath.Join(progFiles, "Google", "Chrome", "Application", "chrome.exe")},
		{"Google Chrome", filepath.Join(progFilesX86, "Google", "Chrome", "Application", "chrome.exe")},
		{"Brave", filepath.Join(progFiles, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")},
		{"Microsoft Edge", filepath.Join(progFilesX86, "Microsoft", "Edge", "Application", "msedge.exe")},
		{"Epic Games Launcher", filepath.Join(progFilesX86, "Epic Games", "Launcher", "Portal", "Binaries", "Win64", "EpicGamesLauncher.exe")},
	}

	for _, c := range wellKnownCandidates {
		addAppIfValid(c.name, c.path)
	}

	res := make([]InstalledApp, 0, len(foundMap))
	for _, app := range foundMap {
		res = append(res, app)
	}

	sort.Slice(res, func(i, j int) bool {
		return strings.ToLower(res[i].Name) < strings.ToLower(res[j].Name)
	})

	appsCacheLock.Lock()
	cachedApps = res
	appsCacheLock.Unlock()

	return res
}

func (s *Service) BrowseExecutable() (string, error) {
	var ofn openFileNameW
	ofn.LStructSize = uint32(unsafe.Sizeof(ofn))

	filter, _ := syscall.UTF16PtrFromString("Executáveis (*.exe)\x00*.exe\x00Todos os Ficheiros (*.*)\x00*.*\x00\x00")
	ofn.LpstrFilter = filter

	buf := make([]uint16, 1024)
	ofn.LpstrFile = &buf[0]
	ofn.NMaxFile = uint32(len(buf))

	title, _ := syscall.UTF16PtrFromString("Selecionar Aplicação (.exe)")
	ofn.LpstrTitle = title

	const ofnFileMustExist = 0x00001000
	const ofnPathMustExist = 0x00000800
	ofn.Flags = ofnFileMustExist | ofnPathMustExist

	ret, _, _ := procGetOpenFileNameW.Call(uintptr(unsafe.Pointer(&ofn)))
	if ret == 0 {
		return "", nil
	}

	selected := syscall.UTF16ToString(buf)
	return strings.TrimSpace(selected), nil
}

func (s *Service) GetAppDetailsByPath(path string) InstalledApp {
	cleaned := strings.TrimSpace(path)
	if cleaned == "" {
		return InstalledApp{}
	}
	base := filepath.Base(cleaned)
	name := strings.TrimSuffix(base, filepath.Ext(base))
	icon := extractIconBase64(cleaned)
	return InstalledApp{
		Name: name,
		Path: cleaned,
		Icon: icon,
	}
}

func (s *Service) LaunchApp(path string) error {
	trimmed := strings.TrimSpace(path)
	if trimmed == "" {
		return fmt.Errorf("caminho de aplicação vazio")
	}
	cmd := exec.Command(trimmed)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow: false,
	}
	return cmd.Start()
}

func (s *Service) OpenURL(rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return fmt.Errorf("URL vazia")
	}
	u, err := url.Parse(trimmed)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return fmt.Errorf("URL inválida: esquema deve ser http ou https")
	}
	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", trimmed)
	return cmd.Start()
}
