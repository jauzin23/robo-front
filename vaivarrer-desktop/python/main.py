"""
VaiVarrer Bot — Agente de Automação Universal
Compilado com Nuitka para C nativo (não usares PyInstaller).

Recebe via stdin JSON com:
  { "session_key": "<base64>", "payload": "<base64>" }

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

# ─── Logging setup ────────────────────────────────────────────────────────────
# Em produção (sem --debug), apenas WARNING+. Em dev, DEBUG.
logging.basicConfig(
    level=logging.WARNING,
    format="[%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("vaivarrer-bot")

# ─── DPI Awareness ────────────────────────────────────────────────────────────
# DEVE ser chamada antes de qualquer chamada Win32 que use coordenadas.
def _set_dpi_awareness():
    try:
        # Per-Monitor v2 DPI awareness (Windows 10 Creators Update+)
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass

# ─── Global queues & events ───────────────────────────────────────────────────
shutdown_event    = threading.Event()
camera_settling   = threading.Event()
bot_active        = threading.Event()

class LatestQueue:
    """Queue que guarda apenas o item mais recente (drop antigos)."""
    def __init__(self):
        self._q = queue.Queue(maxsize=1)
    def put(self, item):
        try:
            while True: self._q.get_nowait()
        except queue.Empty:
            pass
        self._q.put(item)
    def get(self, timeout=None):
        return self._q.get(timeout=timeout)
    def empty(self):
        return self._q.empty()

capture_queue = LatestQueue()
result_queue  = LatestQueue()
move_queue    = LatestQueue()
display_queue = LatestQueue()

# ─── In-memory model loading ──────────────────────────────────────────────────

def decrypt_model_in_memory(session_key_b64: str, payload_b64: str):
    """
    Desencripta o payload AES-256-GCM em memória e carrega o modelo YOLO.

    session_key_b64: chave AES-256 gerada pelo backend para ESTA execução.
    payload_b64:     [nonce 12B][ciphertext][authTag 16B] em base64.

    O modelo .pt NUNCA toca no disco.
    """
    session_key = base64.b64decode(session_key_b64)
    raw_payload = base64.b64decode(payload_b64)

    nonce      = raw_payload[:12]
    ciphertext = raw_payload[12:-16]
    auth_tag   = raw_payload[-16:]

    # Desencriptar com AESGCM (inclui verificação de autenticidade)
    aesgcm = AESGCM(session_key)
    try:
        # O AESGCM da cryptography espera nonce + ciphertext+tag juntos
        decrypted = aesgcm.decrypt(nonce, raw_payload[12:], None)
    except Exception as e:
        log.error("Falha na desencriptação do modelo: %s", e)
        sys.exit(3)

    # Carregar do buffer RAM
    buf = io.BytesIO(decrypted)
    model = YOLO(buf)

    # Limpar memória sensível
    del decrypted
    del buf
    del session_key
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


# ─── License & HWID ──────────────────────────────────────────────────────────

def get_hwid():
    try:
        cmd = ('powershell -ExecutionPolicy Bypass -Command '
               '"(Get-CimInstance -Class Win32_ComputerSystemProduct).UUID"')
        return subprocess.check_output(cmd, shell=True, timeout=5).decode().strip()
    except Exception:
        return "unknown_hwid"


def verify_license_or_exit(license_key: str, api_url: str):
    if not license_key:
        log.error("Chave de licença em falta.")
        sys.exit(2)
    endpoint = f"{api_url.rstrip('/')}/auth/license/verify"
    hwid = get_hwid()
    payload = json.dumps({"chave": license_key, "hwid": hwid}).encode()
    req = urllib.request.Request(
        endpoint, data=payload,
        headers={"Content-Type": "application/json",
                 "User-Agent": "VaiVarrerBot/2.0"},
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


# ─── Heartbeat (verifica licença a cada 5 min) ────────────────────────────────

def heartbeat_thread(license_key: str, api_url: str, server_id: str, access_token: str):
    INTERVAL = 300  # 5 minutos
    endpoint = f"{api_url.rstrip('/')}/models/{server_id}/heartbeat"
    while not shutdown_event.wait(INTERVAL):
        req = urllib.request.Request(
            endpoint, data=b"{}",
            headers={
                "Content-Type":  "application/json",
                "Authorization": f"Bearer {access_token}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = json.loads(resp.read().decode())
                if not body.get("alive"):
                    log.warning("[HEARTBEAT] Licença expirou ou foi revogada. A encerrar...")
                    shutdown_event.set()
                    return
        except Exception:
            # Em caso de erro de rede, não encerrar imediatamente (pode ser falha temporária)
            log.warning("[HEARTBEAT] Falha na verificação — a tentar novamente em %d segundos.", INTERVAL)


# ─── DPI-aware coordinate helpers ─────────────────────────────────────────────

def get_dpi_scale(hwnd):
    """Retorna o factor de escala DPI para um determinado HWND."""
    try:
        dpi = ctypes.windll.user32.GetDpiForWindow(hwnd)
        return dpi / 96.0  # 96 = DPI base (100%)
    except Exception:
        return 1.0


def get_client_area_physical(hwnd):
    """
    Retorna o rectângulo da área cliente em pixels FÍSICOS (não lógicos).
    Corrige o bug em que mss captura pixels físicos mas win32 retorna coordenadas lógicas.
    """
    scale = get_dpi_scale(hwnd)
    point = win32gui.ClientToScreen(hwnd, (0, 0))
    cr    = win32gui.GetClientRect(hwnd)
    # Converter coordenadas lógicas para físicas
    x = int(point[0] * scale)
    y = int(point[1] * scale)
    w = int(cr[2]    * scale)
    h = int(cr[3]    * scale)
    return x, y, x + w, y + h


# ─── Window management ────────────────────────────────────────────────────────

def is_window_fullscreen(hwnd):
    try:
        placement = win32gui.GetWindowPlacement(hwnd)
        return placement[1] == win32con.SW_MAXIMIZE
    except Exception:
        return False


def make_window_not_fullscreen(hwnd):
    if is_window_fullscreen(hwnd):
        keyboard.press("alt")
        keyboard.press_and_release("enter")
        keyboard.release("alt")
        time.sleep(0.5)


def focus_window_with_retry(hwnd, max_retries=3, delay=0.2):
    for _ in range(max_retries):
        try:
            if win32gui.IsIconic(hwnd):
                win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
            win32gui.SetForegroundWindow(hwnd)
            time.sleep(delay)
            if win32gui.GetForegroundWindow() == hwnd:
                return True
        except Exception:
            pass
        time.sleep(delay)
    return False


def organize_windows(game_window):
    monitor_info = win32api.GetMonitorInfo(win32api.MonitorFromWindow(game_window))
    work_area    = monitor_info["Work"]
    sw           = work_area[2] - work_area[0]
    sh           = work_area[3] - work_area[1]
    half_w       = sw // 2

    win32gui.MoveWindow(game_window, half_w, work_area[1], half_w, sh, True)

    cv2.namedWindow("comsRP", cv2.WINDOW_NORMAL | cv2.WINDOW_GUI_NORMAL)
    cv2.moveWindow("comsRP", work_area[0], work_area[1])
    cv2.resizeWindow("comsRP", half_w, sh)


# ─── Threads ──────────────────────────────────────────────────────────────────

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
    with mss.mss() as sct:
        while not shutdown_event.is_set():
            if camera_settling.is_set():
                time.sleep(0.01)
                continue
            region = region_func()
            if not region:
                time.sleep(0.1)
                continue
            img   = sct.grab(region)
            frame = np.array(img)
            frame = cv2.cvtColor(frame, cv2.COLOR_BGRA2BGR)
            capture_queue.put((frame, time.perf_counter()))


def inference_thread(model, frame_width_ref):
    """frame_width_ref: lista mutável [width] para aceder à largura actual da janela."""
    CONFIDENCE_THRESHOLD = 0.65
    EMA_ALPHA = 0.55

    while not shutdown_event.is_set():
        try:
            item = capture_queue.get(timeout=0.1)
            if not item:
                continue
            frame, timestamp = item

            if time.perf_counter() - timestamp > 0.15:
                continue  # Frame demasiado antigo, descartar

            scale       = 0.5
            small_frame = cv2.resize(frame, (0, 0), fx=scale, fy=scale)
            results     = model(small_frame, conf=CONFIDENCE_THRESHOLD, iou=0.45, imgsz=640, verbose=False)

            best_marker = None
            best_score  = 0
            small_w     = small_frame.shape[1]
            center_x    = small_w / 2

            for r in results:
                for box in r.boxes:
                    conf = box.conf.item()
                    x1, y1, x2, y2 = map(int, box.xyxy[0].cpu().numpy())
                    tx = (x1 + x2) / 2
                    score = conf * (1000 / (abs(tx - center_x) + 1))
                    if score > best_score:
                        best_score  = score
                        best_marker = tx / scale  # Escalar de volta para coordenadas originais

            result_queue.put((best_marker, frame.shape[1], best_score, timestamp))

            if best_marker is not None:
                cv2.circle(frame, (int(best_marker), frame.shape[0] // 2), 10, (0, 255, 0), 2)
            display_queue.put(frame)

        except queue.Empty:
            continue


def control_thread(frame_width_ref):
    """
    Sensitivity e tolerância relativas à largura do frame — funciona em qualquer resolução.
    CENTER_TOLERANCE = 3% da largura (não pixels absolutos)
    SCAN_SWEEP = 25% da largura
    SENSITIVITY = 0.5 (multiplicador sobre o offset em pixels)
    """
    COAST_TIMEOUT = 0.5

    state                  = "SEARCHING"
    last_detection_time    = 0
    smoothed_x             = None
    consecutive_detections = 0

    while not shutdown_event.is_set():
        try:
            item = result_queue.get(timeout=0.016)
            if not item:
                continue
            best_marker, width, confidence, timestamp = item

            if time.perf_counter() - timestamp > 0.2:
                continue
            if camera_settling.is_set():
                continue

            # Constantes relativas à resolução actual
            center_tolerance = width * 0.03   # 3% da largura
            scan_sweep_px    = int(width * 0.25)  # 25% da largura
            sensitivity      = 0.5

            if best_marker is not None:
                smoothed_x = (
                    best_marker if smoothed_x is None
                    else 0.55 * best_marker + 0.45 * smoothed_x
                )
                consecutive_detections += 1
                last_detection_time     = time.perf_counter()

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


def focus_thread(hwnd):
    while not shutdown_event.is_set():
        try:
            if win32gui.GetForegroundWindow() != hwnd:
                focus_window_with_retry(hwnd)
        except Exception:
            pass
        time.sleep(2.5)


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    # 1. DPI awareness imediatamente
    _set_dpi_awareness()

    parser = argparse.ArgumentParser(description="VaiVarrer Bot")
    parser.add_argument("--license-key",   dest="license_key",   required=True)
    parser.add_argument("--api-url",       dest="api_url",       default="http://localhost:3001")
    parser.add_argument("--access-token",  dest="access_token",  default="")
    parser.add_argument("--server-id",     dest="server_id",     default="unknown")
    parser.add_argument("--debug",         action="store_true",  help="Activar logging debug")
    args = parser.parse_args()

    if args.debug:
        log.setLevel(logging.DEBUG)
        logging.getLogger().setLevel(logging.DEBUG)

    # 2. Inicializar Interception (lazy — só aqui, não no import)
    log.warning("[INFO] A inicializar driver Interception...")
    try:
        import interception
        from interception import beziercurve
        interception.auto_capture_devices()
        log.warning("[OK] Driver Interception ligado.")
    except Exception as e:
        log.error("Falha ao ligar ao driver Interception: %s", e)
        log.error("Instala o Interception driver e reinicia o PC.")
        sys.exit(4)

    # 3. Verificar licença
    verify_license_or_exit(args.license_key, args.api_url)

    # 4. Carregar modelo da stdin (payload encriptado do backend)
    model = load_model_from_stdin()

    # 5. Encontrar janela do jogo
    target_window = win32gui.FindWindow(None, "Grand Theft Auto V")
    if not target_window:
        log.warning("[AVISO] Janela 'Grand Theft Auto V' não encontrada. A usar janela ativa em 3 segundos...")
        time.sleep(3)
        target_window = win32gui.GetForegroundWindow()

    log.warning("[INFO] Janela de jogo: HWND=%d", target_window)
    make_window_not_fullscreen(target_window)
    organize_windows(target_window)

    # Centrar cursor
    x, y, x2, y2 = get_client_area_physical(target_window)
    win32api.SetCursorPos((x + (x2 - x) // 2, y + (y2 - y) // 2))

    def get_region():
        try:
            rx, ry, rx2, ry2 = get_client_area_physical(target_window)
            return {"top": ry, "left": rx, "width": rx2 - rx, "height": ry2 - ry}
        except Exception:
            return None

    log.warning("[INFO] A iniciar pipeline...")

    # 6. Threads
    frame_width_ref = [1920]  # valor inicial, actualizado pelo capture_thread
    threads = [
        threading.Thread(target=capture_thread,  args=(get_region,),         daemon=True, name="capture"),
        threading.Thread(target=inference_thread, args=(model, frame_width_ref), daemon=True, name="inference"),
        threading.Thread(target=control_thread,   args=(frame_width_ref,),    daemon=True, name="control"),
        threading.Thread(target=mouse_move_thread,                             daemon=True, name="mouse"),
        threading.Thread(target=focus_thread,     args=(target_window,),      daemon=True, name="focus"),
        threading.Thread(target=spam_e_key,                                    daemon=True, name="spam_e"),
        threading.Thread(target=spam_space_key,                                daemon=True, name="spam_space"),
    ]

    # Heartbeat (só se tiver access token)
    if args.access_token:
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
    print("[SUCESSO] Agente ativo e a monitorizar")  # Enviado ao Wails via stdout

    try:
        while not shutdown_event.is_set():
            try:
                frame = display_queue.get(timeout=0.01)
                if frame is not None:
                    small = cv2.resize(frame, (0, 0), fx=0.5, fy=0.5)
                    cv2.imshow("comsRP", small)
            except queue.Empty:
                pass

            key = cv2.waitKey(1) & 0xFF
            if key == ord("q") or keyboard.is_pressed("q"):
                log.warning("[INFO] A encerrar...")
                shutdown_event.set()
                break

            time.sleep(0.001)
    except KeyboardInterrupt:
        shutdown_event.set()
    finally:
        bot_active.clear()
        keyboard.release("w")
        keyboard.release("shift")
        cv2.destroyAllWindows()
        print("[INFO] Agente terminado")
        log.warning("[INFO] Agente terminado.")


if __name__ == "__main__":
    main()