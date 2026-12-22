"""Numeric-only local measurements. Never send frame data or OCR text."""
import itertools
import json
import time
from collections import deque

start = time.monotonic()
counter = itertools.count(1)


def stamp():
    return dict(seq=next(counter), elapsed_ms=int((time.monotonic()-start)*1000), source="python")


def record(event, **fields):
    try:
        print("[VV] " + json.dumps(dict(event=event, **stamp(), data=fields),
                                  allow_nan=False, separators=(",", ":")), flush=True)
    except (ValueError, TypeError, OSError):
        pass


def closed_reason(error):
    try:
        if json.loads(error.read(4096)).get("stop_reason") == "ADMIN_STOP":
            return "ADMIN_STOP"
    except (ValueError, AttributeError, OSError):
        pass
    return "SESSION_CLOSED"


class Vision:
    def __init__(self):
        now = time.monotonic()
        self.captured = self.inferred = self.changed = self.report = now
        self.last = None
        self.frames = self.repeated = self.dark = 0
        self.history = deque(maxlen=3600)

    def capture(self, sample, now):
        self.captured = now
        self.frames += 1
        self.black = max(sample, default=0) <= 15
        self.dark += int(self.black)
        if self.last == sample:
            self.repeated += 1
        else:
            self.changed = now
            self.last = sample

    def fault(self, now):
        if now-self.captured > 2:
            return "CAPTURE_STALE"
        if getattr(self, "black", False):
            return "CAPTURE_DARK"
        if now-self.changed > 3:
            return "CAPTURE_FROZEN"
        if now-self.inferred > 2:
            return "INFERENCE_STALE"
        return None

    def inferred_frame(self, now, **metrics):
        self.inferred = now
        self.history.append((now, metrics))
        if now-self.report >= 1:
            record("VISION", frames=self.frames, repeated=self.repeated, dark=self.dark,
                   interval_ms=int((now-self.report)*1000), **metrics)
            self.report = now
            self.frames = self.repeated = self.dark = 0

    def dump(self):
        now = time.monotonic()
        history = self.history
        self.history = deque(maxlen=3600)
        while history:
            at, metrics = history.popleft()
            if now-at <= 60:
                record("FRAME", at_ms=int((at-start)*1000), **metrics)


vision = Vision()



class Search:
    """Track only active time and acknowledged full sweeps since the last target."""
    limit = 30

    def __init__(self):
        self.reset()

    def reset(self):
        self.seconds = 0.0
        self.rotations = 0

    def advance(self, seconds, paused):
        if not paused:
            self.seconds += seconds

    def completed(self):
        self.rotations += 1
        return self.rotations >= self.limit


class CompleteTracker:
    """Detect service completion when the HUD disappears near zero remaining actions."""

    def __init__(self, low_threshold=5, missing_after_one=2, missing_after_low=3):
        self.low_threshold = low_threshold
        self.missing_after_one = missing_after_one
        self.missing_after_low = missing_after_low
        self.saw_one = False
        self.last_value = None
        self.missing = 0

    def update(self, value, has_frame, focused=True, dark=False):
        if value is not None:
            self.last_value = value
            self.missing = 0
            if value == 1:
                self.saw_one = True
            return value == 0
        if not has_frame or not focused or dark:
            return False
        if self.saw_one:
            self.missing += 1
            return self.missing >= self.missing_after_one
        if self.last_value is not None and self.last_value <= self.low_threshold:
            self.missing += 1
            return self.missing >= self.missing_after_low
        return False


class OcrFilter:
    """Reject isolated OCR jumps (e.g., 500 -> 1 or 1 -> 2) unless confirmed on 2 consecutive reads."""

    def __init__(self, max_step_down=10):
        self.max_step_down = max_step_down
        self.confirmed = None
        self.pending = None

    def accept(self, raw):
        if raw is None:
            self.pending = None
            return None
        if self.confirmed is None:
            if raw > 0:
                self.confirmed = raw
                self.pending = None
                return raw
            if self.pending == raw:
                self.confirmed = raw
                self.pending = None
                return raw
            self.pending = raw
            return None
        if 0 <= self.confirmed - raw <= self.max_step_down:
            self.confirmed = raw
            self.pending = None
            return raw
        if self.pending is not None and abs(raw - self.pending) <= 2:
            self.confirmed = raw
            self.pending = None
            return raw
        self.pending = raw
        return None
