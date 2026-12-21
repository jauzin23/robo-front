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
