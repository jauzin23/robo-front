package bot

import (
	"archive/zip"
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync/atomic"
	"time"
	"vaivarrer-desktop/backend/paths"
)

var desktopVersion = "v1.2.3"

func SetVersion(version string) { desktopVersion = version }

const rotateBytes = 10 << 20

var sessionName = regexp.MustCompile("^[a-fA-F0-9-]{36}$")
var eventName = regexp.MustCompile("^[A-Z_]{2,44}$")
var sha = regexp.MustCompile("^[a-f0-9]{64}$")
var fields = strings.Fields("frame width height latency_ms age_ms before after confidence target paused frames repeated dark interval_ms accepted remaining previous count max search_ms mickeys angle_deg step total_steps yaw_deg actions_done relocations scale threshold iou at_ms duration_ms code lost exit_code")

type measurement struct {
	Event   string         `json:"event"`
	Data    map[string]any `json:"data"`
	Elapsed int64          `json:"elapsed_ms"`
}
type diagnostics struct {
	timeout atomic.Bool
	queue   chan measurement
	done    chan struct{}
	lost    atomic.Int64
	started time.Time
}

func logsRoot() string { return filepath.Join(paths.AppHomeDir(), "logs") }
func openDiagnostics(root, id string, limit int64, warn func()) *diagnostics {
	if !sessionName.MatchString(id) {
		id = fmt.Sprintf("local-%d", time.Now().UnixNano())
	}
	d := &diagnostics{queue: make(chan measurement, 512), done: make(chan struct{}), started: time.Now()}
	go func() {
		defer close(d.done)
		if err := d.write(root, id, limit); err != nil {
			warn()
			for range d.queue {
			}
		}
	}()
	return d
}
func (d *diagnostics) close() { close(d.queue); <-d.done }
func (d *diagnostics) record(m measurement) {
	if !eventName.MatchString(m.Event) {
		return
	}
	if len(d.queue) > 480 && m.Event == "FRAME" {
		d.lost.Add(1)
		return
	}
	select {
	case d.queue <- m:
	default:
		d.lost.Add(1)
	}
}
func sanitize(raw map[string]any) map[string]any {
	result := map[string]any{}
	for _, k := range fields {
		switch v := raw[k].(type) {
		case bool, float64, int, int64:
			result[k] = v
		}
	}
	if h, ok := raw["sha256"].(string); ok && sha.MatchString(h) {
		result["sha256"] = h
	}
	if r, ok := raw["reason"].(string); ok {
		switch r {
		case "TIMEOUT_MAX_RELOCATIONS", "SESSION_CLOSED", "ADMIN_STOP", "SHUTDOWN", "GOAL", "USER_STOP_BUTTON", "KEYBOARD_INTERRUPT":
			result["reason"] = r
		default:
			if strings.HasPrefix(r, "USER_KEY_") {
				result["reason"] = "USER_KEY_STOP"
			}
		}
	}
	return result
}
func (d *diagnostics) write(root, id string, limit int64) error {
	dir := filepath.Join(root, d.started.UTC().Format("2006-01-02"), id)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	var file *os.File
	var w *bufio.Writer
	var size int64
	part, seq := 0, 0
	finish := func() error {
		if file == nil {
			return nil
		}
		err := w.Flush()
		syncErr := file.Sync()
		closeErr := file.Close()
		file = nil
		if err != nil {
			return err
		}
		if syncErr != nil {
			return syncErr
		}
		return closeErr
	}
	defer finish()
	for {
		select {
		case <-tick.C:
			if w != nil {
				if err := w.Flush(); err != nil {
					return err
				}
			}
		case m, ok := <-d.queue:
			if !ok {
				return finish()
			}
			if file == nil || size >= limit {
				if err := finish(); err != nil {
					return err
				}
				pruneLogs(root, time.Now(), 200<<20-limit)
				for {
					part++
					f, err := os.OpenFile(filepath.Join(dir, fmt.Sprintf("events-%03d.jsonl", part)), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
					if os.IsExist(err) {
						continue
					}
					if err != nil {
						return err
					}
					file = f
					w = bufio.NewWriterSize(f, 32768)
					size = 0
					break
				}
			}
			seq++
			data := sanitize(m.Data)
			if n := d.lost.Swap(0); n > 0 {
				data["lost"] = n
			}
			source := "python"
			if m.Event == "ENGINE" {
				data["version"] = desktopVersion
				data["protocol"] = 2
			}
			if m.Event == "ENGINE" || m.Event == "EXIT" {
				source = "go"
				m.Elapsed = time.Since(d.started).Milliseconds()
			}
			line, err := json.Marshal(map[string]any{"v": 1, "session": id, "seq": seq, "utc": time.Now().UTC(), "elapsed_ms": m.Elapsed, "event": m.Event, "source": source, "data": data})
			if err != nil {
				return err
			}
			n, err := w.Write(append(line, '\n'))
			if err != nil {
				return err
			}
			size += int64(n)
		}
	}
}

func pruneLogs(root string, now time.Time, budget int64) {
	type entry struct {
		path string
		info fs.FileInfo
	}
	var files []entry
	filepath.WalkDir(root, func(p string, f fs.DirEntry, err error) error {
		if err == nil && f.Type().IsRegular() && strings.HasPrefix(f.Name(), "events-") && filepath.Ext(p) == ".jsonl" {
			if info, e := f.Info(); e == nil {
				files = append(files, entry{p, info})
				budget -= info.Size()
			}
		}
		return nil
	})
	sort.Slice(files, func(i, j int) bool { return files[i].info.ModTime().Before(files[j].info.ModTime()) })
	for _, f := range files {
		if budget >= 0 && now.Sub(f.info.ModTime()) <= 7*24*time.Hour {
			break
		}
		if os.Remove(f.path) == nil {
			budget += f.info.Size()
		}
	}
}

// Only local files written by the diagnostics writer are eligible for export.
func (s *Service) OpenDiagnostics(export bool) error {
	root := logsRoot()
	if err := os.MkdirAll(root, 0700); err != nil {
		return err
	}
	if export {
		f, err := os.CreateTemp(paths.AppHomeDir(), "diagnostico-*.zip")
		if err != nil {
			return err
		}
		z := zip.NewWriter(f)
		err = filepath.WalkDir(root, func(p string, item fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if !item.Type().IsRegular() || !strings.HasPrefix(item.Name(), "events-") || filepath.Ext(p) != ".jsonl" {
				return nil
			}
			rel, err := filepath.Rel(root, p)
			if err != nil {
				return err
			}
			input, err := os.Open(p)
			if err != nil {
				return err
			}
			defer input.Close()
			out, err := z.Create(filepath.ToSlash(rel))
			if err != nil {
				return err
			}
			_, err = io.Copy(out, input)
			return err
		})
		ze := z.Close()
		fe := f.Close()
		if err != nil || ze != nil || fe != nil {
			os.Remove(f.Name())
			return fmt.Errorf("falha ao exportar diagnóstico")
		}
		return exec.Command("explorer.exe", "/select,", f.Name()).Start()
	}
	return exec.Command("explorer.exe", root).Start()
}
