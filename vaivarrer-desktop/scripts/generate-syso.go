package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/tc-hib/winres"
	"github.com/tc-hib/winres/version"
)

type WailsConfig struct {
	Info struct {
		CompanyName    string `json:"companyName"`
		ProductName    string `json:"productName"`
		ProductVersion string `json:"productVersion"`
		Copyright      string `json:"copyright"`
		Comments       string `json:"comments"`
	} `json:"info"`
}

func main() {
	var verFlag = flag.String("version", "", "Product version (e.g. 0.1.6)")
	var outFlag = flag.String("out", "rsrc_windows_amd64.syso", "Output syso file")
	flag.Parse()

	desktopDir, err := os.Getwd()
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error getting working directory: %v\n", err)
		os.Exit(1)
	}

	// Read wails.json for fallback info
	var wailsCfg WailsConfig
	wailsJsonPath := filepath.Join(desktopDir, "wails.json")
	if data, err := os.ReadFile(wailsJsonPath); err == nil {
		_ = json.Unmarshal(data, &wailsCfg)
	}

	productVer := *verFlag
	if productVer == "" {
		productVer = wailsCfg.Info.ProductVersion
	}
	productVer = strings.TrimPrefix(strings.TrimSpace(productVer), "v")
	if productVer == "" {
		productVer = "0.1.6"
	}

	companyName := wailsCfg.Info.CompanyName
	if companyName == "" {
		companyName = "VaiVarrer"
	}
	productName := wailsCfg.Info.ProductName
	if productName == "" {
		productName = "VaiVarrer"
	}
	copyright := wailsCfg.Info.Copyright
	if copyright == "" {
		copyright = "Copyright © 2026 VaiVarrer"
	}
	comments := wailsCfg.Info.Comments
	if comments == "" {
		comments = "VaiVarrer Desktop Application"
	}

	fmt.Printf("Generating Windows resource (.syso) for version %s...\n", productVer)

	rs := winres.ResourceSet{}

	// 1. Icon
	iconPath := filepath.Join(desktopDir, "build", "windows", "icon.ico")
	iconFile, err := os.Open(iconPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error opening icon %s: %v\n", iconPath, err)
		os.Exit(1)
	}
	defer iconFile.Close()

	ico, err := winres.LoadICO(iconFile)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error parsing ICO: %v\n", err)
		os.Exit(1)
	}
	if err := rs.SetIcon(winres.RT_ICON, ico); err != nil {
		fmt.Fprintf(os.Stderr, "Error setting icon: %v\n", err)
		os.Exit(1)
	}

	// 2. Manifest
	manifestPath := filepath.Join(desktopDir, "build", "windows", "wails.exe.manifest")
	manifestBytes, err := os.ReadFile(manifestPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error reading manifest: %v\n", err)
		os.Exit(1)
	}
	manifestStr := string(manifestBytes)
	manifestStr = strings.ReplaceAll(manifestStr, "{{.Name}}", productName)
	manifestStr = strings.ReplaceAll(manifestStr, "{{.Info.ProductVersion}}", productVer)
	xmlData, err := winres.AppManifestFromXML([]byte(manifestStr))
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error parsing manifest: %v\n", err)
		os.Exit(1)
	}
	rs.SetManifest(xmlData)

	// 3. Version Info
	infoPath := filepath.Join(desktopDir, "build", "windows", "info.json")
	infoBytes, err := os.ReadFile(infoPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error reading info.json: %v\n", err)
		os.Exit(1)
	}

	// Expand template variables in info.json
	infoStr := string(infoBytes)
	infoStr = strings.ReplaceAll(infoStr, "{{.Info.ProductVersion}}", productVer)
	infoStr = strings.ReplaceAll(infoStr, "{{.Info.CompanyName}}", companyName)
	infoStr = strings.ReplaceAll(infoStr, "{{.Info.ProductName}}", productName)
	infoStr = strings.ReplaceAll(infoStr, "{{.Info.Copyright}}", copyright)
	infoStr = strings.ReplaceAll(infoStr, "{{.Info.Comments}}", comments)

	var v version.Info
	if err := v.UnmarshalJSON([]byte(infoStr)); err != nil {
		fmt.Fprintf(os.Stderr, "Error unmarshalling version info: %v\n", err)
		os.Exit(1)
	}
	rs.SetVersionInfo(v)

	// 4. Output .syso
	outPath := filepath.Join(desktopDir, *outFlag)
	outFile, err := os.Create(outPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error creating output file %s: %v\n", outPath, err)
		os.Exit(1)
	}
	defer outFile.Close()

	if err := rs.WriteObject(outFile, winres.ArchAMD64); err != nil {
		fmt.Fprintf(os.Stderr, "Error writing syso object: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("[OK] Successfully created %s\n", outPath)
}
