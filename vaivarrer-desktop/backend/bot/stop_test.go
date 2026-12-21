package bot

import (
	"io"
	"strings"
	"testing"
)

func TestCleanStopIsNotKey(t *testing.T) {
	if explicitKeyStop("[STATUS] STOPPED_CLEANLY\nAgente terminado e todas as teclas libertadas") {
		t.Fatal("bogus key press")
	}
	if !explicitKeyStop("[STATUS] STOPPED_BY_USER_KEY") {
		t.Fatal("missing explicit key")
	}
	d := openDiagnostics(t.TempDir(), "", rotateBytes, func() { t.Error("disk") })
	s := &Service{}
	s.streamWithBuffer("bot:log", io.NopCloser(strings.NewReader("[VV] {\"event\":\"TIMEOUT\",\"data\":{\"reason\":\"TIMEOUT_MAX_RELOCATIONS\"}}\n[STATUS] STOPPED_CLEANLY\n")), false, d)
	d.close()
	if s.stoppedByUserKey || !d.timeout.Load() {
		t.Fatal("incorrect terminal reason")
	}
}
