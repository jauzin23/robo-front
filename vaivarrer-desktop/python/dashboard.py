"""Read-only session telemetry. Never use a screen or title fallback."""
import ctypes
from diagnostics import record
import json
import os
import re
import threading
import time
import urllib.request
from ctypes import wintypes


def game_pid(hwnd):
    if not hwnd:
        return None
    import win32gui
    import win32process
    if not win32gui.IsWindow(hwnd) or win32gui.IsIconic(hwnd) or win32gui.GetForegroundWindow() != hwnd:
        return None
    pid = win32process.GetWindowThreadProcessId(hwnd)[1]
    kernel = ctypes.WinDLL("kernel32")
    kernel.OpenProcess.restype = wintypes.HANDLE
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return None
    try:
        path = ctypes.create_unicode_buffer(32768)
        size = wintypes.DWORD(len(path))
        if not kernel.QueryFullProcessImageNameW(wintypes.HANDLE(handle), 0, path, ctypes.byref(size)):
            return None
        if re.fullmatch(r"FiveM(?:_b[0-9]+)?_GTAProcess\.exe|GTA5\.exe", os.path.basename(path.value), re.I):
            return pid
    finally:
        kernel.CloseHandle(wintypes.HANDLE(handle))


def thumbnail(hwnd, allowed):
    if not hwnd or not allowed():
        return None
    import cv2
    from windows_capture import WindowsCapture
    capture = WindowsCapture(window_hwnd=hwnd, cursor_capture=False, draw_border=True)
    ready = threading.Event()
    result = []

    @capture.event
    def on_frame_arrived(frame, control):
        try:
            if allowed() and frame.width and frame.height:
                scale = min(640 / frame.width, 360 / frame.height, 1)
                pixels = cv2.resize(frame.frame_buffer, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
                if pixels[:, :, :3].max() > 15:
                    ok, data = cv2.imencode(".jpg", pixels[:, :, :3], [cv2.IMWRITE_JPEG_QUALITY, 72])
                    if ok and data.size <= 102400:
                        result.append(data.tobytes())
        finally:
            control.stop()
            ready.set()

    @capture.event
    def on_closed():
        ready.set()

    stream = capture.start_free_threaded()
    if not ready.wait(1):
        stream.stop()
        return None
    return result[0] if result and allowed() else None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def publish(config, hwnd, state, paused, shutdown):
    base = config.get("api_url", "").rstrip("/")
    session = config.get("session_id")
    if not session or not base.startswith("https://"):
        return
    url = f"{base}/cliente/sessoes/{session}/"
    opener = urllib.request.build_opener(NoRedirect)
    seq = 0
    total = None
    last = time.monotonic()
    active = demand = next_frame = next_ping = 0
    sharing = False
    pid = None

    def send(path, data, mime, method):
        headers = {"Authorization": "Bearer " + config["access_token"],
                   "Content-Type": mime, "X-Frame": str(time.monotonic_ns() // 1000000),
                   "User-Agent": "VaiVarrerBot/2.0"}
        req = urllib.request.Request(url + path, data=data, method=method, headers=headers)
        started = time.monotonic()
        code = 0
        try:
            with opener.open(req, timeout=5) as response:
                code = response.status
                return response.read(1024)
        except urllib.error.HTTPError as error:
            code = error.code
            raise
        finally:
            record(path.upper(), code=code, duration_ms=int((time.monotonic()-started)*1000))

    while not shutdown.wait(0.2):
        now = time.monotonic()
        if not paused.is_set():
            active += now - last
        last = now
        left = state.get("last_actions")
        if isinstance(left, int) and 0 <= left <= 1000000:
            total = max(total or state.get("initial_actions") or 0, left)
        else:
            left = None
        try:
            if now >= next_ping:
                next_ping = now + 5
                seq += 1
                body = dict(seq=seq, ms=int(active * 1000), paused=paused.is_set(),
                            total=total if left is not None else None, left=left)
                reply = json.loads(send("presenca", json.dumps(body).encode(), "application/json", "POST"))
                demand = now + min(6000, reply["previewForMs"]) / 1000
            if now >= demand or paused.is_set():
                if sharing:
                    print("[Dashboard] Partilha terminada", flush=True)
                    sharing = False
                continue
            if hwnd and now >= next_frame:
                next_frame = now + 2
                pid = pid or game_pid(hwnd)
                def allowed():
                    return (pid and time.monotonic() < demand and not paused.is_set()
                            and not shutdown.is_set() and game_pid(hwnd) == pid)
                if allowed():
                    if not sharing:
                        print("[Dashboard] A partilhar a janela do jogo", flush=True)
                        sharing = True
                    data = thumbnail(hwnd, allowed)
                    if data and allowed():
                        send("preview", data, "image/jpeg", "PUT")
                    else:
                        record("FRAME_REJECTED")
                else:
                    record("WINDOW_REJECTED")
            elif not hwnd:
                record("NO_WINDOW")
        except Exception:
            # Dashboard outages must never interrupt the local session.
            record("DASHBOARD_ERROR")
            demand = 0
