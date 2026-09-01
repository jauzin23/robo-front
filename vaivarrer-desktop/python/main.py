"""
VaiVarrer Bot — Agente de Automação Universal
Compilado com Nuitka para C nativo.

Produção: recebe modelo encriptado via stdin (AES-256-GCM one-time key).
Dev:      alterar DEV_MODE = True no código fonte para testes locais.

O modelo .pt NUNCA é gravado em disco — desencriptado 100% em RAM.
"""

import sys
import os
import io
import gc
import json
import time
import base64
import queue
import logging
import argparse
import threading
import ctypes
import ctypes.wintypes
import subprocess
import urllib.request
import urllib.error

import cv2
import numpy as np
import mss
import win32gui
import win32con
import win32api
import keyboard
import torch

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from ultralytics import YOLO

# ─── DEV MODE ─────────────────────────────────────────────────────────────────
# APENAS alterar aqui no código fonte para testes locais.
# Em binários de produção compilados com Nuitka, DEV_MODE é SEMPRE False.
# Para testar: mudar para True, correr `python main.py --license-key dev`
DEV_MODE = False
DEV_MODEL_PATH = "best.pt"

# ─── Logging ──────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.WARNING,
    format="[%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("vaivarrer-bot")

# ─── Constants ────────────────────────────────────────────────────────────────
CAPTURE_FPS = 30
CAPTURE_INTERVAL = 1.0 / CAPTURE_FPS
CONFIDENCE_THRESHOLD = 0.72
FRAME_STALE_SEC = 0.15
RESULT_STALE_SEC = 0.2
OVERLAY_FPS = 60

# Win32 constants for overlay
WDA_EXCLUDEFROMCAPTURE = 0x00000011
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_NOACTIVATE = 0x08000000
GWL_EXSTYLE = -20

# ─── DPI Awareness ────────────────────────────────────────────────────────────
def _set_dpi_awareness():
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


# ─── Global queues & events ───────────────────────────────────────────────────
shutdown_event = threading.Event()
camera_settling = threading.Event()
bot_active = threading.Event()


class LatestQueue:
    """Queue que guarda apenas o item mais recente (descarta antigos)."""
    def __init__(self):
        self._q = queue.Queue(maxsize=1)

    def put(self, item):
        try:
            while True:
                self._q.get_nowait()
        except queue.Empty:
            pass
        self._q.put(item)

    def get(self, timeout=None):
        return self._q.get(timeout=timeout)

    def empty(self):
        return self._q.empty()


capture_queue = LatestQueue()
result_queue = LatestQueue()
move_queue = LatestQueue()

# Estado partilhado para a overlay (thread-safe via lock)
_overlay_lock = threading.Lock()
_overlay_bbox = None  # (x1, y1, x2, y2) em coordenadas do frame original, ou None


def set_overlay_bbox(bbox):
    global _overlay_bbox
    with _overlay_lock:
        _overlay_bbox = bbox


def get_overlay_bbox():
    with _overlay_lock:
        return _overlay_bbox


# ─── In-memory model loading ─────────────────────────────────────────────────

def decrypt_model_in_memory(session_key_b64: str, payload_b64: str):
    """
    Desencripta o payload AES-256-GCM em memória e carrega o modelo YOLO.
    O modelo .pt NUNCA toca no disco.
    """
    session_key = base64.b64decode(session_key_b64)
    raw_payload = base64.b64decode(payload_b64)

    nonce = raw_payload[:12]

    aesgcm = AESGCM(session_key)
    try:
        decrypted = aesgcm.decrypt(nonce, raw_payload[12:], None)
    except Exception as e:
        log.error("Falha na desencriptação do modelo: %s", e)
        sys.exit(3)

    buf = io.BytesIO(decrypted)
    model = YOLO(buf)

    del decrypted, buf, session_key
    gc.collect()

    log.warning("[OK] Modelo carregado em memória.")
    return model


def load_model_from_stdin():
    """Lê JSON do stdin com session_key + payload e carrega modelo em RAM."""
    log.warning("[INFO] A aguardar payload do modelo via stdin...")
    try:
        raw = sys.stdin.buffer.readline()
        data = json.loads(raw.decode("utf-8"))
        return decrypt_model_in_memory(data["session_key"], data["payload"])
    except Exception as e:
        log.error("Erro ao ler payload do stdin: %s", e)
        sys.exit(3)


def load_model_dev():
    """DEV ONLY: carrega modelo .pt directamente do disco."""
    model_path = os.path.join(os.path.dirname(__file__), DEV_MODEL_PATH)
    if not os.path.exists(model_path):
        log.error("[DEV] Modelo não encontrado: %s", model_path)
        sys.exit(3)
    log.warning("[DEV] A carregar modelo local: %s", model_path)
    return YOLO(model_path)


# ─── License & HWID ──────────────────────────────────────────────────────────

def get_hwid():
    try:
        cmd = (
            'powershell -NoProfile -ExecutionPolicy Bypass -Command '
            '"(Get-CimInstance -Class Win32_ComputerSystemProduct).UUID"'
        )
        result = subprocess.check_output(cmd, shell=True, timeout=5).decode().strip()
        if not result or result.lower() in ("", "none", "to be filled by o.e.m."):
            log.error("[HWID] UUID inválido obtido: %s", result)
            sys.exit(5)
        return result
    except Exception as e:
        log.error("[HWID] Falha ao obter UUID do hardware: %s", e)
        sys.exit(5)


def verify_license_or_exit(license_key: str, api_url: str):
    if not license_key:
        log.error("Chave de licença em falta.")
        sys.exit(2)
    endpoint = f"{api_url.rstrip('/')}/auth/license/verify"
    hwid = get_hwid()
    payload = json.dumps({"chave": license_key, "hwid": hwid}).encode()
    req = urllib.request.Request(
        endpoint,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "User-Agent": "VaiVarrerBot/2.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            body = json.loads(resp.read().decode())
            if not body.get("allowed"):
                log.error("Licença rejeitada: %s", body.get("reason", "desconhecido"))
                sys.exit(2)
    except urllib.error.HTTPError as e:
        log.error("Licença rejeitada: HTTP %s", e.code)
        sys.exit(2)
    except Exception as e:
        log.error("Falha na validação de licença: %s", e)
        sys.exit(2)
    log.warning("[OK] Licença válida.")


# ─── Heartbeat ────────────────────────────────────────────────────────────────

def heartbeat_thread(license_key: str, api_url: str, server_id: str, access_token: str):
    INTERVAL = 300
    endpoint = f"{api_url.rstrip('/')}/models/{server_id}/heartbeat"
    while not shutdown_event.wait(INTERVAL):
        req = urllib.request.Request(
            endpoint,
            data=b"{}",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {access_token}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = json.loads(resp.read().decode())
                if not body.get("alive"):
                    log.warning("[HEARTBEAT] Licença expirou ou revogada. A encerrar...")
                    shutdown_event.set()
                    return
        except Exception:
            log.warning("[HEARTBEAT] Falha na verificação — retry em %ds.", INTERVAL)


# ─── DPI-aware coordinate helpers ─────────────────────────────────────────────

def get_dpi_scale(hwnd):
    try:
        dpi = ctypes.windll.user32.GetDpiForWindow(hwnd)
        return dpi / 96.0
    except Exception:
        return 1.0


def get_client_area_physical(hwnd):
    """Retorna (x, y, x2, y2) da área cliente em pixels físicos."""
    scale = get_dpi_scale(hwnd)
    point = win32gui.ClientToScreen(hwnd, (0, 0))
    cr = win32gui.GetClientRect(hwnd)
    x = int(point[0] * scale)
    y = int(point[1] * scale)
    w = int(cr[2] * scale)
    h = int(cr[3] * scale)
    return x, y, x + w, y + h


def get_window_rect(hwnd):
    """Retorna (x, y, w, h) da janela inteira (incluindo bordas)."""
    try:
        rect = win32gui.GetWindowRect(hwnd)
        return rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]
    except Exception:
        return 0, 0, 0, 0


# ─── Overlay (PySide6) ───────────────────────────────────────────────────────

def overlay_thread(game_hwnd):
    """
    Thread dedicada à overlay PySide6.
    Janela transparente, click-through, always-on-top, invisível em screenshot.
    Desenha ESP box verde lima (#00FF41) nas coordenadas da deteção.
    """
    try:
        from PySide6.QtWidgets import QApplication, QWidget
        from PySide6.QtCore import Qt, QTimer, QRect
        from PySide6.QtGui import QPainter, QColor, QPen, QBrush, QRadialGradient
    except ImportError:
        log.warning("[OVERLAY] PySide6 não disponível — overlay desativada.")
        return

    class ESPOverlay(QWidget):
        def __init__(self, game_hwnd):
            super().__init__()
            self.game_hwnd = game_hwnd

            # Janela transparente, frameless, always-on-top, tool (sem taskbar)
            self.setWindowFlags(
                Qt.FramelessWindowHint
                | Qt.WindowStaysOnTopHint
                | Qt.Tool
                | Qt.WindowDoesNotAcceptFocus
            )
            self.setAttribute(Qt.WA_TranslucentBackground, True)
            self.setAttribute(Qt.WA_ShowWithoutActivating, True)

            # Posição inicial
            self._update_geometry()

            self.show()

            # Tornar click-through e invisível em screenshots via Win32
            self._setup_win32()

            # Timer de render a 60fps
            self._timer = QTimer(self)
            self._timer.timeout.connect(self._tick)
            self._timer.start(1000 // OVERLAY_FPS)

            # Timer de reposicionamento (cada 500ms)
            self._pos_timer = QTimer(self)
            self._pos_timer.timeout.connect(self._update_geometry)
            self._pos_timer.start(500)

        def _setup_win32(self):
            """Configura flags Win32 para click-through e exclusão de screen capture."""
            hwnd = int(self.winId())
            try:
                # Click-through: WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE
                style = ctypes.windll.user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
                style |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE
                ctypes.windll.user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)

                # Invisível em PrintScreen/OBS (Windows 10 2004+)
                ctypes.windll.user32.SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)
            except Exception as e:
                log.warning("[OVERLAY] Falha ao configurar Win32: %s", e)

        def _update_geometry(self):
            """Reposiciona a overlay sobre a janela do jogo."""
            try:
                if not win32gui.IsWindow(self.game_hwnd):
                    return
                rect = win32gui.GetWindowRect(self.game_hwnd)
                x, y, x2, y2 = rect
                self.setGeometry(x, y, x2 - x, y2 - y)
            except Exception:
                pass

        def _tick(self):
            """Chamado a 60fps — verifica shutdown e redesenha."""
            if shutdown_event.is_set():
                QApplication.instance().quit()
                return
            self.update()

        def paintEvent(self, event):
            bbox = get_overlay_bbox()
            if bbox is None:
                return

            painter = QPainter(self)
            painter.setRenderHint(QPainter.Antialiasing, True)

            bx1, by1, bx2, by2 = bbox

            # Converter coordenadas do frame (captura MSS) para coordenadas da overlay
            try:
                # Área cliente do jogo em coordenadas de ecrã
                cx, cy, cx2, cy2 = get_client_area_physical(self.game_hwnd)
                client_w = cx2 - cx
                client_h = cy2 - cy

                # Offset da área cliente relativamente à janela
                wx, wy, _, _ = win32gui.GetWindowRect(self.game_hwnd)
                offset_x = cx - wx
                offset_y = cy - wy

                # Escalar bbox (que está em pixels do frame capturado)
                # para pixels da overlay (que está sobre a janela inteira)
                overlay_w = self.width()
                overlay_h = self.height()
                win_w = overlay_w
                win_h = overlay_h

                if client_w <= 0 or client_h <= 0:
                    painter.end()
                    return

                # As coordenadas do bbox são relativas ao frame capturado (client area)
                # Precisamos de as converter para coordenadas da overlay (window area)
                scale_x = 1.0  # MSS captura em pixels físicos, overlay está em pixels lógicos
                scale_y = 1.0

                dpi_scale = get_dpi_scale(self.game_hwnd)
                if dpi_scale > 0:
                    scale_x = 1.0 / dpi_scale
                    scale_y = 1.0 / dpi_scale

                draw_x1 = int(bx1 * scale_x) + offset_x
                draw_y1 = int(by1 * scale_y) + offset_y
                draw_x2 = int(bx2 * scale_x) + offset_x
                draw_y2 = int(by2 * scale_y) + offset_y

            except Exception:
                painter.end()
                return

            box_w = draw_x2 - draw_x1
            box_h = draw_y2 - draw_y1

            if box_w <= 0 or box_h <= 0:
                painter.end()
                return

            # ── Glow exterior suave ──
            glow_color = QColor(0, 255, 65, 40)  # #00FF41 com alpha baixo
            glow_pen = QPen(glow_color, 6)
            glow_pen.setJoinStyle(Qt.MiterJoin)
            painter.setPen(glow_pen)
            painter.setBrush(Qt.NoBrush)
            painter.drawRect(draw_x1 - 2, draw_y1 - 2, box_w + 4, box_h + 4)

            # ── ESP Box principal ──
            esp_color = QColor(0, 255, 65, 200)  # #00FF41
            esp_pen = QPen(esp_color, 2)
            esp_pen.setJoinStyle(Qt.MiterJoin)
            painter.setPen(esp_pen)
            painter.setBrush(Qt.NoBrush)
            painter.drawRect(draw_x1, draw_y1, box_w, box_h)

            # ── Ponto central ──
            center_x = draw_x1 + box_w // 2
            center_y = draw_y1 + box_h // 2
            dot_color = QColor(255, 255, 255, 220)
            painter.setPen(Qt.NoPen)
            painter.setBrush(QBrush(dot_color))
            painter.drawEllipse(center_x - 3, center_y - 3, 6, 6)

            painter.end()

    app = QApplication.instance()
    if app is None:
        app = QApplication(sys.argv)

    overlay = ESPOverlay(game_hwnd)

    # Correr event loop Qt até shutdown
    app.exec()


# ─── Bot Threads ──────────────────────────────────────────────────────────────

def spam_e_key():
    INTERVAL = 0.05
    while not shutdown_event.is_set():
        if bot_active.wait(timeout=0.1):
            interception.press("e")
            time.sleep(INTERVAL)


def spam_space_key():
    INTERVAL = 2.2
    while not shutdown_event.is_set():
        if bot_active.wait(timeout=0.1):
            interception.press("space")
            time.sleep(INTERVAL)


def mouse_move_thread():
    SETTLE_DELAY = 0.1
    while not shutdown_event.is_set():
        try:
            cmd = move_queue.get(timeout=0.1)
            if cmd:
                dx, dy = cmd
                camera_settling.set()
                interception.move_relative(dx, dy)
                time.sleep(SETTLE_DELAY)
                camera_settling.clear()
        except queue.Empty:
            continue


def capture_thread(region_func):
    """Captura frames a 30fps."""
    with mss.mss() as sct:
        while not shutdown_event.is_set():
            frame_start = time.perf_counter()

            if camera_settling.is_set():
                time.sleep(0.01)
                continue

            region = region_func()
            if not region:
                time.sleep(0.1)
                continue

            img = sct.grab(region)
            frame = np.array(img)
            frame = cv2.cvtColor(frame, cv2.COLOR_BGRA2BGR)
            capture_queue.put((frame, time.perf_counter()))

            # Limitar a 30fps
            elapsed = time.perf_counter() - frame_start
            if elapsed < CAPTURE_INTERVAL:
                time.sleep(CAPTURE_INTERVAL - elapsed)


def inference_thread(model, frame_width_ref):
    """Corre YOLO nos frames capturados. Publica resultados e bbox para overlay."""
    while not shutdown_event.is_set():
        try:
            item = capture_queue.get(timeout=0.1)
            if not item:
                continue
            frame, timestamp = item

            if time.perf_counter() - timestamp > FRAME_STALE_SEC:
                continue

            scale = 0.5
            small_frame = cv2.resize(frame, (0, 0), fx=scale, fy=scale)
            results = model(
                small_frame,
                conf=CONFIDENCE_THRESHOLD,
                iou=0.45,
                imgsz=640,
                verbose=False,
            )

            best_marker = None
            best_bbox = None
            best_score = 0
            small_w = small_frame.shape[1]
            center_x = small_w / 2

            for r in results:
                for box in r.boxes:
                    conf = box.conf.item()
                    x1, y1, x2, y2 = map(int, box.xyxy[0].cpu().numpy())
                    tx = (x1 + x2) / 2
                    score = conf * (1000 / (abs(tx - center_x) + 1))
                    if score > best_score:
                        best_score = score
                        best_marker = tx / scale
                        # Escalar bbox de volta para coordenadas originais do frame
                        best_bbox = (
                            int(x1 / scale),
                            int(y1 / scale),
                            int(x2 / scale),
                            int(y2 / scale),
                        )

            # Publicar resultado para o control_thread
            result_queue.put((best_marker, frame.shape[1], best_score, timestamp))

            # Publicar bbox para a overlay
            set_overlay_bbox(best_bbox)

        except queue.Empty:
            continue


def control_thread(frame_width_ref):
    """
    Controlo do bot com sensitivity relativa à resolução.
    Pausa automaticamente se o jogo perder o foco.
    """
    COAST_TIMEOUT = 0.5

    state = "SEARCHING"
    last_detection_time = 0
    smoothed_x = None
    consecutive_detections = 0

    while not shutdown_event.is_set():
        try:
            item = result_queue.get(timeout=0.016)
            if not item:
                continue
            best_marker, width, confidence, timestamp = item

            if time.perf_counter() - timestamp > RESULT_STALE_SEC:
                continue
            if camera_settling.is_set():
                continue

            # Constantes relativas à resolução
            center_tolerance = width * 0.03
            scan_sweep_px = int(width * 0.25)
            sensitivity = 0.5

            if best_marker is not None:
                smoothed_x = (
                    best_marker
                    if smoothed_x is None
                    else 0.55 * best_marker + 0.45 * smoothed_x
                )
                consecutive_detections += 1
                last_detection_time = time.perf_counter()

                if consecutive_detections >= 2:
                    state = "TRACKING"
                    bot_active.set()

                    offset = smoothed_x - (width / 2)
                    if abs(offset) > center_tolerance:
                        move_queue.put((int(offset * sensitivity), 0))
                    else:
                        keyboard.press("w")
                        keyboard.press("shift")
            else:
                consecutive_detections = 0
                if state == "TRACKING":
                    state = "COASTING"

                if state == "COASTING":
                    if time.perf_counter() - last_detection_time > COAST_TIMEOUT:
                        state = "SEARCHING"
                        bot_active.clear()
                        keyboard.release("w")
                        keyboard.release("shift")

                if state == "SEARCHING":
                    move_queue.put((scan_sweep_px, 0))

        except queue.Empty:
            continue


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    _set_dpi_awareness()

    parser = argparse.ArgumentParser(description="VaiVarrer Bot")
    parser.add_argument("--license-key", dest="license_key", required=True)
    parser.add_argument("--api-url", dest="api_url", default="")
    parser.add_argument("--access-token", dest="access_token", default="")
    parser.add_argument("--server-id", dest="server_id", default="")
    parser.add_argument("--debug", action="store_true", help="Activar logging debug")
    args = parser.parse_args()

    if args.debug:
        log.setLevel(logging.DEBUG)
        logging.getLogger().setLevel(logging.DEBUG)

    # ── Validação de argumentos obrigatórios (sem fallbacks inseguros) ──
    if not DEV_MODE:
        if not args.api_url:
            log.error("--api-url é obrigatório em produção.")
            sys.exit(1)
        if not args.server_id:
            log.error("--server-id é obrigatório em produção.")
            sys.exit(1)

    # ── Inicializar Interception ──
    log.warning("[INFO] A inicializar driver Interception...")
    try:
        global interception
        import interception
        interception.auto_capture_devices()
        log.warning("[OK] Driver Interception ligado.")
    except Exception as e:
        log.error("Falha ao ligar ao driver Interception: %s", e)
        log.error("Instala o Interception driver e reinicia o PC.")
        sys.exit(4)

    # ── Licença & Modelo ──
    if DEV_MODE:
        log.warning("[DEV] Modo de desenvolvimento ativo — sem validação de licença.")
        model = load_model_dev()
    else:
        verify_license_or_exit(args.license_key, args.api_url)
        model = load_model_from_stdin()

    # ── Encontrar janela do jogo ──
    target_window = win32gui.FindWindow(None, "Grand Theft Auto V")
    if not target_window:
        # Tentar FiveM
        target_window = win32gui.FindWindow(None, "FiveM")
    if not target_window:
        log.warning("[AVISO] Janela do jogo não encontrada. A usar janela ativa em 3s...")
        time.sleep(3)
        target_window = win32gui.GetForegroundWindow()

    if not target_window:
        log.error("Nenhuma janela encontrada.")
        sys.exit(6)

    log.warning("[INFO] Janela de jogo: HWND=%d", target_window)

    # Centrar cursor na janela do jogo
    try:
        x, y, x2, y2 = get_client_area_physical(target_window)
        win32api.SetCursorPos((x + (x2 - x) // 2, y + (y2 - y) // 2))
    except Exception:
        pass

    def get_region():
        try:
            rx, ry, rx2, ry2 = get_client_area_physical(target_window)
            return {"top": ry, "left": rx, "width": rx2 - rx, "height": ry2 - ry}
        except Exception:
            return None

    log.warning("[INFO] A iniciar pipeline...")

    # ── Threads ──
    frame_width_ref = [1920]
    threads = [
        threading.Thread(target=capture_thread, args=(get_region,), daemon=True, name="capture"),
        threading.Thread(target=inference_thread, args=(model, frame_width_ref), daemon=True, name="inference"),
        threading.Thread(target=control_thread, args=(frame_width_ref,), daemon=True, name="control"),
        threading.Thread(target=mouse_move_thread, daemon=True, name="mouse"),
        threading.Thread(target=spam_e_key, daemon=True, name="spam_e"),
        threading.Thread(target=spam_space_key, daemon=True, name="spam_space"),
    ]

    # Overlay (thread separada com event loop Qt)
    overlay_t = threading.Thread(
        target=overlay_thread, args=(target_window,), daemon=True, name="overlay"
    )
    threads.append(overlay_t)

    # Heartbeat (produção apenas)
    if not DEV_MODE and args.access_token:
        threads.append(
            threading.Thread(
                target=heartbeat_thread,
                args=(args.license_key, args.api_url, args.server_id, args.access_token),
                daemon=True,
                name="heartbeat",
            )
        )

    for t in threads:
        t.start()

    log.warning("[SUCESSO] Agente ativo.")
    print("[SUCESSO] Agente ativo e a monitorizar")

    try:
        while not shutdown_event.is_set():
            if keyboard.is_pressed("q"):
                log.warning("[INFO] Tecla Q — a encerrar...")
                shutdown_event.set()
                break
            time.sleep(0.05)
    except KeyboardInterrupt:
        shutdown_event.set()
    finally:
        bot_active.clear()
        set_overlay_bbox(None)
        keyboard.release("w")
        keyboard.release("shift")
        print("[INFO] Agente terminado")
        log.warning("[INFO] Agente terminado.")


if __name__ == "__main__":
    main()