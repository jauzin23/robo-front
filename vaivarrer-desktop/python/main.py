"""
VaiVarrer Bot - Agente de Automação Universal (Produção)
=======================================================================================
Compilado com Nuitka para C nativo (100% SendInput Nativo | Sem Driver Externo).

Segurança:
- Recebe credenciais de sessão e modelo encriptado via stdin (AES-256-GCM one-time key).
- O modelo .pt NUNCA é gravado em disco - desencriptado 100% em RAM.
- Validação contínua de HWID e Heartbeat de sessão a cada 60s.
- Zero credenciais ou tokens em argumentos de linha de comando (Anti-Process Inspection).

Performance & Controlo:
- Rotação 100% Independente de Resolução & Aspect Ratio (1080p, 1440p, 4K, 21:9 Ultrawide).
- Aimbot Proporcional Closed-Loop com amortecimento suave (sem overshoot).
- Varrimento em Leque Expansivo com Confirmação por Frames Limpos.
- Gating de Movimento: Roda no sítio e só sprinta (W + Shift) quando alinhado com o alvo.
"""

import sys
import os

if sys.stdout:
    try:
        sys.stdout.reconfigure(line_buffering=True)
    except Exception:
        pass
if sys.stderr:
    try:
        sys.stderr.reconfigure(line_buffering=True)
    except Exception:
        pass

# Feedback imediato de inicialização para a interface Wails
print("[LOADING] A iniciar motor de automação...", flush=True)

import io
import gc
import re
import json
import time
import math
import struct
import base64
import queue
import logging
import argparse
import threading
import atexit
import traceback
import ctypes
import xml.etree.ElementTree as ET
from ctypes import wintypes
from dataclasses import dataclass
from typing import Optional, Tuple, List, Dict, Any
from datetime import datetime, timedelta
import urllib.request
import urllib.error
import subprocess

print("[LOADING] A carregar módulos neurais e de visão...", flush=True)

try:
    import cv2
    import numpy as np
    import mss
    import win32gui
    import win32con
    import win32api
    import win32process
    import onnxruntime as ort
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ImportError as e:
    sys.stderr.write(f"[MODEL_ERROR] Dependencia essencial em falta ou corrompida: {e}\n")
    sys.stderr.flush()
    sys.exit(3)




# ─── Motor de Inferência ONNX Runtime (Leve, Rápido & 100% em RAM) ────────────

class OnnxYoloModel:
    """
    Motor de inferência nativo ONNX Runtime (CPU/AVX2).
    Elimina o overhead do PyTorch/Ultralytics e carrega 100% a partir de bytes em RAM.
    """

    def __init__(self, model_bytes_or_path: Any, prefer_gpu: bool = False):
        if ort is None:
            raise RuntimeError("onnxruntime não está instalado.")

        opts = ort.SessionOptions()
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        opts.enable_mem_pattern = True
        opts.intra_op_num_threads = 2

        available = ort.get_available_providers()
        providers = []
        if prefer_gpu and "DmlExecutionProvider" in available:
            providers.append("DmlExecutionProvider")
        providers.append("CPUExecutionProvider")

        active_provider = "CPUExecutionProvider"
        try:
            if isinstance(model_bytes_or_path, (bytes, bytearray)):
                self.session = ort.InferenceSession(
                    model_bytes_or_path, sess_options=opts, providers=providers
                )
            else:
                self.session = ort.InferenceSession(
                    str(model_bytes_or_path), sess_options=opts, providers=providers
                )
            active_provider = self.session.get_providers()[0]
        except Exception as e:
            # Fallback seguro para CPU
            if isinstance(model_bytes_or_path, (bytes, bytearray)):
                self.session = ort.InferenceSession(
                    model_bytes_or_path, sess_options=opts, providers=["CPUExecutionProvider"]
                )
            else:
                self.session = ort.InferenceSession(
                    str(model_bytes_or_path), sess_options=opts, providers=["CPUExecutionProvider"]
                )
            active_provider = "CPUExecutionProvider"

        print(f"[LOADING] Motor YOLO ONNX ativo com acelerador: {active_provider}", flush=True)

        self.input_name = self.session.get_inputs()[0].name
        shape = self.session.get_inputs()[0].shape
        self.img_size = shape[2] if len(shape) >= 4 and isinstance(shape[2], int) else 640

    def predict_raw(
        self, frame: np.ndarray, conf: float = 0.5, iou: float = 0.45, scale: float = 1.0
    ) -> List[Tuple[float, Tuple[int, int, int, int]]]:
        h, w = frame.shape[:2]
        blob = cv2.dnn.blobFromImage(
            frame, 1.0 / 255.0, (self.img_size, self.img_size), swapRB=True, crop=False
        )
        outputs = self.session.run(None, {self.input_name: blob})[0]
        preds = np.transpose(outputs[0], (1, 0))
        boxes = preds[:, :4]
        scores = preds[:, 4:]
        # Avaliar estritamente a classe 0 (marcador), descartando classe 1 (interagir deprecated)
        if scores.shape[1] > 1:
            class_scores = scores[:, 0]
        elif scores.shape[1] == 1:
            class_scores = scores[:, 0]
        else:
            class_scores = np.max(scores, axis=1)

        mask = class_scores >= conf
        if not np.any(mask):
            return []

        fb = boxes[mask]
        fs = class_scores[mask]
        xf = w / self.img_size
        yf = h / self.img_size
        x1 = (fb[:, 0] - fb[:, 2] / 2.0) * xf
        y1 = (fb[:, 1] - fb[:, 3] / 2.0) * yf
        bw = fb[:, 2] * xf
        bh = fb[:, 3] * yf

        boxes_nms = np.stack([x1, y1, bw, bh], axis=1).tolist()
        indices = cv2.dnn.NMSBoxes(boxes_nms, fs.tolist(), conf, iou)

        raw_detections: List[Tuple[float, Tuple[int, int, int, int]]] = []
        orig_h = int(round(h / scale)) if scale < 0.99 else h
        horizon_y_min = int(round(orig_h * HORIZON_CUT_RATIO))

        if len(indices) > 0:
            for idx in indices.flatten():
                if scale < 0.99:
                    box_x1 = int(round(float(x1[idx]) / scale))
                    box_y1 = int(round(float(y1[idx]) / scale))
                    box_x2 = int(round((float(x1[idx]) + float(bw[idx])) / scale))
                    box_y2 = int(round((float(y1[idx]) + float(bh[idx])) / scale))
                else:
                    box_x1 = int(round(float(x1[idx])))
                    box_y1 = int(round(float(y1[idx])))
                    box_x2 = int(round(float(x1[idx] + bw[idx])))
                    box_y2 = int(round(float(y1[idx] + bh[idx])))

                # 1. Filtro de Corte Horizontal (se configurado > 0.0)
                if HORIZON_CUT_RATIO > 0.0 and box_y2 <= horizon_y_min:
                    continue

                # 2. Filtro de Tamanho Mínimo, Área e Proporção (elimina ruído e reflexos/luzes azuis distantes)
                bw_px = box_x2 - box_x1
                bh_px = box_y2 - box_y1
                if MIN_TARGET_SIZE_PX > 0 and (bw_px < MIN_TARGET_SIZE_PX or bh_px < MIN_TARGET_SIZE_PX):
                    continue
                if MIN_TARGET_AREA_PX > 0 and (bw_px * bh_px) < MIN_TARGET_AREA_PX:
                    continue
                aspect = float(bw_px) / max(1.0, float(bh_px))
                if aspect < 0.25 or aspect > 4.0:
                    continue

                raw_detections.append(
                    (
                        float(fs[idx]),
                        (
                            box_x1,
                            box_y1,
                            box_x2,
                            box_y2,
                        ),
                    )
                )
        return raw_detections

print("[LOADING] Módulos carregados com sucesso.", flush=True)

# ─── 1. MODO DE DESENVOLVIMENTO & MODELO ───────────────────────────────────────
DEV_MODE = False
DEV_MODEL_PATH = "atlantic_v2.onnx"
CONFIDENCE_THRESHOLD = 0.65   # Confiança mínima para aceitar uma deteção YOLO
YOLO_IMG_SIZE = 640           # Resolução de inferência YOLO
YOLO_IOU = 0.45               # Limiar IoU para NMS (Non-Maximum Suppression)
FRAME_SCALE = 0.75             # Compressão equilibrada (75%) — economiza 44% de píxeis mantendo detalhes finos

# ─── 2. DEADZONES DE MIRA & CONE DE MOVIMENTO ─────────────────────────────────
# 15px de deadzone: câmara não mexe quando o alvo está quase centrado.
# A 1440p (2560px) isso é ~0.6° — imperceptível mas elimina micro-tremores durante sprint.
AIM_TOLERANCE_PX = 15
SPRINT_CONE_DEG = 8.0          # Só sprinta quando alinhado a <8° — menos jitter durante corrida
SPRINT_RELEASE_CONE_DEG = 12.0

# ─── 3. CALIBRAÇÃO DE CÂMARA & AIMBOT ─────────────────────────────────────────
# Estes valores são substituídos em runtime por detect_calibration() + cameraSensitivity.
MAX_AIM_STEP  = 120            # Hard cap anti-flick — fixo, não escala com cameraSensitivity
AIMBOT_GAIN   = 0.40           # P-controller gain. Envia 40% da correcção por frame.
                               # < 0.5 garante estabilidade com latência de 2-3 frames @30FPS.
                               # cameraSensitivity (slow/normal/fast) ajusta este valor em runtime.
BASE_FOV_16_9 = 70.0          # FOV horizontal base em 16:9 (GTA V default)

# ─── 4. VARRIMENTO 360° ────────────────────────────────────────────────────────
# 4 viragens de 90° = cobertura exacta de 360° sem overlap
SEARCH_PATTERN_STEPS = [90.0, 90.0, 90.0, 90.0]
SCAN_CONFIRMATION_FRAMES = 4   # ~120ms de confirmação antes de cada sweep (anti-crash)
SWEEP_STEP_DELAY = 0.008       # 8ms por sub-passo — movimento natural, não detetável como cheat
INTER_SWEEP_PAUSE = 0.15       # Pausa (s) entre sweeps consecutivos para o jogo "respirar"
RELOCATE_STEP_SEC = 0.45
COAST_DURATION = 0.35          # Segundos a manter sprint após perder alvo

# ─── 4.1 ANTI-STUCK & FILTROS GEOMÉTRICOS ─────────────────────────────────────
STUCK_TIMEOUT_SEC = 60.0
UNSTICK_TURN_DEG = 150.0
# UNSTICK_TURN_MICKEYS é calculado em runtime após calibração
UNSTICK_TURN_MICKEYS = 1050   # fallback: 150° × 7.0
HORIZON_CUT_RATIO = 0.0
MIN_TARGET_SIZE_PX = 8
MIN_TARGET_AREA_PX = 64

# ─── 5. TAXAS DE CAPTURA & LATÊNCIA ───────────────────────────────────────────
CAPTURE_FPS = 20
CAPTURE_INTERVAL = 1.0 / CAPTURE_FPS
FRAME_STALE_SEC = 0.85
RESULT_STALE_SEC = 1.10

# Taxa de OCR (a cada 4.0s — ações restantes mudam lentamente; poupa CPU/GIL para YOLO)
OCR_INTERVAL = 4.0            # Segundos entre verificações de OCR

# ─── 6. DIRECTINPUT SCANCODES & VIRTUAL KEYS ──────────────────────────────────
SCANCODE_ESCAPE = 0x01
SCANCODE_W = 0x11
SCANCODE_A = 0x1E
SCANCODE_S = 0x1F
SCANCODE_D = 0x20
SCANCODE_E = 0x12
SCANCODE_Q = 0x10
SCANCODE_U = 0x16
SCANCODE_I = 0x17
SCANCODE_T = 0x14
SCANCODE_SPACE = 0x39
SCANCODE_LSHIFT = 0x2A
SCANCODE_RSHIFT = 0x36
SCANCODE_LCONTROL = 0x1D
SCANCODE_LALT = 0x38
SCANCODE_ENTER = 0x1C
SCANCODE_F8 = 0x42
SCANCODE_BACK = 0x0E

VK_RETURN = 0x0D
VK_ESCAPE = 0x1B
VK_SPACE = 0x20
VK_BACK = 0x08
VK_SHIFT = 0x10
VK_LSHIFT = 0xA0
VK_RSHIFT = 0xA1
VK_CONTROL = 0x11
VK_LCONTROL = 0xA2
VK_MENU = 0x12
VK_LMENU = 0xA4
VK_F8 = 0x77
VK_W = 0x57
VK_A = 0x41
VK_S = 0x53
VK_D = 0x44
VK_E = 0x45
VK_Q = 0x51
VK_U = 0x55
VK_I = 0x49
VK_T = 0x54

ALL_CONTROL_KEYS = [
    (VK_W, SCANCODE_W),
    (VK_A, SCANCODE_A),
    (VK_S, SCANCODE_S),
    (VK_D, SCANCODE_D),
    (VK_E, SCANCODE_E),
    (VK_SPACE, SCANCODE_SPACE),
    (VK_SHIFT, SCANCODE_LSHIFT),
    (VK_LSHIFT, SCANCODE_LSHIFT),
    (VK_RSHIFT, SCANCODE_RSHIFT),
    (VK_CONTROL, SCANCODE_LCONTROL),
    (VK_LCONTROL, SCANCODE_LCONTROL),
    (VK_MENU, SCANCODE_LALT),
    (VK_LMENU, SCANCODE_LALT),
]

SPAM_E_INTERVAL = 0.05        # Intervalo (s) entre cada toque de E (interação)
SPAM_SPACE_INTERVAL = 2.2     # Intervalo (s) entre cada salto (bot_active gate — só salta em TRACKING)

# ─── Registo / Logging Estruturado para o Wails ────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("vaivarrer-bot")


# ─── DPI Awareness ────────────────────────────────────────────────────────────
def set_dpi_awareness():
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def set_high_res_timer():
    """Define a resolução do timer do Windows para 1ms (elimina o jitter de 15.6ms do time.sleep)."""
    try:
        ctypes.windll.winmm.timeBeginPeriod(1)
    except Exception:
        pass


def reset_high_res_timer():
    try:
        ctypes.windll.winmm.timeEndPeriod(1)
    except Exception:
        pass


# ─── Win32 SendInput Structures & Functions ───────────────────────────────────
PUL = ctypes.POINTER(ctypes.c_ulong)


class KeyBdInput(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", PUL),
    ]


class HardwareInput(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class MouseInput(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", PUL),
    ]


class Input_I(ctypes.Union):
    _fields_ = [
        ("ki", KeyBdInput),
        ("mi", MouseInput),
        ("hi", HardwareInput),
    ]


class Input(ctypes.Structure):
    _fields_ = [
        ("type", wintypes.DWORD),
        ("ii", Input_I),
    ]


INPUT_MOUSE = 0
INPUT_KEYBOARD = 1

KEYEVENTF_KEYDOWN = 0x0000
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_SCANCODE = 0x0008
MOUSEEVENTF_MOVE = 0x0001


def send_keyboard(scancode: int, is_release: bool = False):
    flags = KEYEVENTF_SCANCODE
    if is_release:
        flags |= KEYEVENTF_KEYUP
    extra = ctypes.c_ulong(0)
    ii_ = Input_I()
    ii_.ki = KeyBdInput(0, scancode, flags, 0, ctypes.pointer(extra))
    x = Input(ctypes.c_ulong(INPUT_KEYBOARD), ii_)
    ctypes.windll.user32.SendInput(1, ctypes.pointer(x), ctypes.sizeof(x))


def send_keyboard_vk_scan(vk: int, scancode: int, is_release: bool = False):
    """Envia evento de teclado único com Virtual Key e Hardware Scancode combinados sem duplicação."""
    flags = 0
    if is_release:
        flags |= KEYEVENTF_KEYUP
    extra = ctypes.c_ulong(0)
    ii_ = Input_I()
    ii_.ki = KeyBdInput(vk, scancode, flags, 0, ctypes.pointer(extra))
    x = Input(ctypes.c_ulong(INPUT_KEYBOARD), ii_)
    ctypes.windll.user32.SendInput(1, ctypes.pointer(x), ctypes.sizeof(x))


def tap_key(scancode: int, duration: float = 0.02):
    send_keyboard(scancode, is_release=False)
    time.sleep(duration)
    send_keyboard(scancode, is_release=True)


def tap_key_vk_scan(vk: int, scancode: int, duration: float = 0.05):
    """Pressiona e liberta tecla sincronizada via SendInput único (compatível com motor 3D e CEF)."""
    send_keyboard_vk_scan(vk, scancode, is_release=False)
    time.sleep(duration)
    send_keyboard_vk_scan(vk, scancode, is_release=True)


def release_all_keys():
    """
    Liberta incondicionalmente todas as teclas de controlo, movimento, ação e navegação.
    Envia sinal de libertação duplo (KEYUP):
    1. Hardware Scancode via SendInput (para o motor 3D/DirectInput do GTA V)
    2. Virtual Key Code via keybd_event (para a consola CEF/Windows/GUI)
    Elimina qualquer possibilidade de teclas presas (W, Shift, E, etc.).
    """
    for vk, sc in ALL_CONTROL_KEYS:
        try:
            send_keyboard(sc, is_release=True)
            ctypes.windll.user32.keybd_event(vk, sc, KEYEVENTF_KEYUP, 0)
        except Exception:
            pass


def tap_key_robust(vk: int, scancode: int, duration: float = 0.05):
    """Pressiona e liberta tecla de forma robusta e limpa."""
    tap_key_vk_scan(vk, scancode, duration=duration)


def force_foreground_window(hwnd: int):
    """
    Garante que a janela alvo passa para primeiro plano com foco de teclado,
    utilizando a técnica Win32 AttachThreadInput para contornar restrições do SO.
    """
    if not hwnd or not win32gui.IsWindow(hwnd):
        return
    try:
        cur_fg = win32gui.GetForegroundWindow()
        if cur_fg == hwnd:
            return
        cur_thread = win32api.GetCurrentThreadId()
        fg_thread = win32process.GetWindowThreadProcessId(cur_fg)[0] if cur_fg else 0
        target_thread = win32process.GetWindowThreadProcessId(hwnd)[0]

        if fg_thread and fg_thread != cur_thread:
            ctypes.windll.user32.AttachThreadInput(cur_thread, fg_thread, True)
        if target_thread and target_thread != cur_thread:
            ctypes.windll.user32.AttachThreadInput(cur_thread, target_thread, True)

        win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
        win32gui.BringWindowToTop(hwnd)
        win32gui.SetForegroundWindow(hwnd)

        if fg_thread and fg_thread != cur_thread:
            ctypes.windll.user32.AttachThreadInput(cur_thread, fg_thread, False)
        if target_thread and target_thread != cur_thread:
            ctypes.windll.user32.AttachThreadInput(cur_thread, target_thread, False)
    except Exception as e:
        log.warning("[AVISO] Falha ao focar janela do jogo: %s", e)


def send_mouse_relative(dx: int, dy: int = 0):
    if dx == 0 and dy == 0:
        return
    extra = ctypes.c_ulong(0)
    ii_ = Input_I()
    ii_.mi = MouseInput(int(dx), int(dy), 0, MOUSEEVENTF_MOVE, 0, ctypes.pointer(extra))
    x = Input(ctypes.c_ulong(INPUT_MOUSE), ii_)
    ctypes.windll.user32.SendInput(1, ctypes.pointer(x), ctypes.sizeof(x))


def smooth_mouse_turn(total_dx: int, steps: int = 4, delay_per_step: float = 0.0):
    if total_dx == 0:
        return
    # Se sem delay, envia o movimento completo num único SendInput — sem overhead
    if delay_per_step <= 0:
        send_mouse_relative(total_dx, 0)
        return
    # Com delay: divide em micro-passos para viragens suaves (ex: 90° sweep ou anti-stuck 150°)
    actual_steps = max(2, min(8, steps if steps > 0 else 4))
    step_dx = int(total_dx / actual_steps)
    remainder = total_dx - (step_dx * actual_steps)
    for i in range(actual_steps):
        d = step_dx + (remainder if i == actual_steps - 1 else 0)
        if d != 0:
            send_mouse_relative(d, 0)
        time.sleep(delay_per_step)


# ─── Geometria 3D Perspetiva & Aimbot ─────────────────────────────────────────

def calculate_aimbot_mickeys(
    target_x: float,
    frame_w: int,
    pixels_per_mickey: float,
    gain: float = None,
) -> int:
    """
    Pixel-to-mickey conversion with P-controller damping.
    `gain` (AIMBOT_GAIN) prevents oscillation by sending only a fraction of the
    total correction per frame. With 2-3 frame latency @30FPS, gain must be < 0.5
    for stability. Set via cameraSensitivity in runtime.
    """
    if frame_w <= 0 or pixels_per_mickey <= 0:
        return 0

    center_x = frame_w / 2.0
    pixel_offset = target_x - center_x

    if abs(pixel_offset) <= AIM_TOLERANCE_PX:
        return 0

    g = gain if gain is not None else AIMBOT_GAIN
    raw = (pixel_offset / pixels_per_mickey) * g
    return max(-MAX_AIM_STEP, min(MAX_AIM_STEP, int(round(raw))))


# Mantido para compatibilidade com telemetria (yaw_angle_deg nos eventos AIM_CORRECTION / TARGET_LOCKED)
def screen_x_to_yaw_angle(
    target_x: float, frame_w: int, frame_h: int, base_fov_16_9: float = BASE_FOV_16_9
) -> float:
    if frame_w <= 0 or frame_h <= 0:
        return 0.0
    aspect_ratio = float(frame_w) / float(frame_h)
    base_aspect = 16.0 / 9.0
    half_fov_base_rad = math.radians(base_fov_16_9 / 2.0)
    tan_half_fov_h = (aspect_ratio / base_aspect) * math.tan(half_fov_base_rad)
    center_x = frame_w / 2.0
    u = (target_x - center_x) / center_x
    yaw_rad = math.atan(u * tan_half_fov_h)
    return math.degrees(yaw_rad)



@dataclass
class TargetInfo:
    target_x: float
    target_y: float
    yaw_angle_deg: float
    confidence: float
    bbox: Tuple[int, int, int, int]


class TargetTracker:
    def __init__(self):
        self.last_target_x: Optional[float] = None
        self.last_target_y: Optional[float] = None

    def reset(self):
        self.last_target_x = None
        self.last_target_y = None

    def select_best_target(
        self, detections: List[Tuple[float, Tuple[int, int, int, int]]], frame_w: int, frame_h: int
    ) -> Optional[TargetInfo]:
        if not detections or frame_w <= 0 or frame_h <= 0:
            return None

        best_target: Optional[TargetInfo] = None
        best_score = -999999.0
        center_x = frame_w / 2.0

        for conf, (x1, y1, x2, y2) in detections:
            tx = (x1 + x2) / 2.0
            ty = float(y2)

            yaw_deg = screen_x_to_yaw_angle(tx, frame_w, frame_h)
            abs_yaw = abs(yaw_deg)
            norm_y = ty / float(frame_h)

            score = (conf * 50.0) + (norm_y * 80.0) - (abs_yaw * 2.5)

            if self.last_target_x is not None and self.last_target_y is not None:
                dx = abs(tx - self.last_target_x) / float(frame_w)
                dy = abs(ty - self.last_target_y) / float(frame_h)
                if dx < 0.18 and dy < 0.18:
                    score += 45.0

            if score > best_score:
                best_score = score
                best_target = TargetInfo(
                    target_x=tx,
                    target_y=ty,
                    yaw_angle_deg=yaw_deg,
                    confidence=conf,
                    bbox=(x1, y1, x2, y2),
                )

        if best_target:
            self.last_target_x = best_target.target_x
            self.last_target_y = best_target.target_y

        return best_target

# ─── Estruturas de Comunicação das Filas ──────────────────────────────────────

@dataclass
class FrameData:
    frame: np.ndarray
    frame_id: int
    timestamp: float


@dataclass
class InferenceResult:
    target: Optional[TargetInfo]
    frame_w: int
    frame_h: int
    timestamp: float
    frame_id: int



@dataclass
class CalibrationResult:
    pixels_per_mickey: float   # px deslocados por mickey (aimbot)
    mouse_360_counts:  int     # mickeys para 360° completo (sweeps)
    fov_h_deg:         float
    screen_w:          int
    screen_h:          int
    mouse_scale:       int     # sensibilidade lida do fivem.cfg
    source:            str     # "auto_measured" | "dpi_override" | "formula_estimate"


def _read_config_params() -> dict:
    """Lê resolução, FOV e mouse_scale dos configs do GTA V / FiveM."""
    params: Dict[str, Any] = {
        "screen_w":    1920,
        "screen_h":    1080,
        "fov_h_deg":   70.0,
        "mouse_scale": 30,
    }

    for xml_path in [
        os.path.expandvars(r"%APPDATA%\CitizenFX\gta5_settings.xml"),
        os.path.expandvars(r"%USERPROFILE%\Documents\Rockstar Games\GTA V\settings.xml"),
    ]:
        if not os.path.exists(xml_path):
            continue
        try:
            root  = ET.parse(xml_path).getroot()
            video = root.find("video")
            if video is not None:
                sw = video.find("ScreenWidth")
                sh = video.find("ScreenHeight")
                if sw is not None:
                    params["screen_w"] = int(sw.get("value", 1920))
                if sh is not None:
                    params["screen_h"] = int(sh.get("value", 1080))
            break
        except Exception as e:
            log.debug("[CALIB] Erro ao ler XML: %s", e)

    # GTA V usa 70° em 16:9 e escala horizontalmente com o aspect ratio
    aspect     = params["screen_w"] / max(1, params["screen_h"])
    half_base  = math.radians(70.0 / 2.0)
    tan_actual = (aspect / (16.0 / 9.0)) * math.tan(half_base)
    params["fov_h_deg"] = round(math.degrees(2.0 * math.atan(tan_actual)), 2)

    cfg_path = os.path.expandvars(r"%APPDATA%\CitizenFX\fivem.cfg")
    if os.path.exists(cfg_path):
        try:
            with open(cfg_path, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if "profile_mouseOnFootScale" in line:
                        parts = line.strip().split('"')
                        if len(parts) >= 4:
                            params["mouse_scale"] = int(parts[3])
                            break
        except Exception as e:
            log.debug("[CALIB] Erro ao ler fivem.cfg: %s", e)

    return params


def _pixels_per_mickey_from_formula(cfg: dict, dpi: int = 800) -> float:
    """
    Fallback quando a medição directa não é possível.
    GTA_BASE_360: mickeys para 360° a 800 DPI com scale=100 (medido pela comunidade).
    Scale é inverso: scale=30 → mais mickeys para a mesma rotação.
    """
    GTA_BASE_360 = 2000
    mouse_360 = GTA_BASE_360 * (100.0 / max(1, cfg["mouse_scale"])) * (dpi / 800.0)
    # px_per_mickey ≈ (degrees_per_mickey / fov_h) × screen_w, onde degrees_per_mickey = 360/mouse_360
    return (360.0 / mouse_360 / cfg["fov_h_deg"]) * cfg["screen_w"]


def auto_calibrate_pixels_per_mickey(
    sct,
    region:       dict,
    test_mickeys: int   = 200,
    wait_s:       float = 0.20,
    n_samples:    int   = 2,
) -> Optional[float]:
    """
    Calibração por optical flow com 2 amostras + mediana.
    test_mickeys=200 e wait_s=0.20s tornam o movimento menos visível e mais orgânico.
    Retorna px/mickey, ou None se o jogo ainda estiver em menu/loading.
    """
    try:
        def grab_gray():
            img = sct.grab(region)
            raw = np.frombuffer(img.raw, dtype=np.uint8).reshape(img.height, img.width, 4)
            bgr = cv2.cvtColor(raw, cv2.COLOR_BGRA2BGR)
            return cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)

        samples: List[float] = []

        for i in range(n_samples):
            f1 = grab_gray()

            send_mouse_relative(test_mickeys, 0)
            time.sleep(wait_s)

            f2 = grab_gray()

            send_mouse_relative(-test_mickeys, 0)
            time.sleep(wait_s)

            (shift_x, _shift_y), response = cv2.phaseCorrelate(f1, f2)
            pixel_shift = abs(shift_x)

            if pixel_shift < 3.0 or response < 0.08:
                log.debug("[CALIB] Amostra %d rejeitada: shift=%.1fpx conf=%.2f", i + 1, pixel_shift, response)
                continue

            samples.append(pixel_shift)
            log.debug("[CALIB] Amostra %d: %.1fpx (conf=%.2f)", i + 1, pixel_shift, response)

            # Pausa entre amostras para o jogo "respirar" (mais orgânico)
            if i < n_samples - 1:
                time.sleep(0.15)

        if not samples:
            log.warning("[CALIB] Todas as amostras rejeitadas — jogo em menu ou ecrã estático.")
            return None

        # Mediana robusta a outliers
        pixel_shift_med = sorted(samples)[len(samples) // 2]
        px_per_mickey = pixel_shift_med / test_mickeys

        log.info(
            "[CALIB] Auto-calibração: %d/%d amostras válidas | mediana=%.1fpx | %.4f px/mickey",
            len(samples), n_samples, pixel_shift_med, px_per_mickey,
        )
        return px_per_mickey

    except AttributeError:
        log.warning("[CALIB] phaseCorrelate não disponível. A usar fallback.")
        return None
    except Exception as e:
        log.error("[CALIB] Erro na auto-calibração: %s", e)
        return None



def detect_calibration(session_data: dict, sct, region: Optional[dict]) -> "CalibrationResult":
    """
    Priority chain:
    1. DPI manual em session_data.user_settings.mouseDpi
    2. Auto-medição via phaseCorrelate (se jogo estiver carregado)
    3. Fórmula com mouse_scale do fivem.cfg + DPI=800 assumido
    """
    cfg = _read_config_params()
    user_settings = session_data.get("user_settings") or {}
    dpi_override  = user_settings.get("mouseDpi") or user_settings.get("mouse_dpi")

    px_per_mickey: float
    source: str

    if dpi_override and int(dpi_override) > 0:
        dpi = int(dpi_override)
        px_per_mickey = _pixels_per_mickey_from_formula(cfg, dpi=dpi)
        source = "dpi_override"
        log.info("[CALIB] DPI=%d definido pelo utilizador → %.4f px/mickey", dpi, px_per_mickey)

    else:
        log.info("[CALIB] A tentar auto-calibração por optical flow...")
        measured = None
        if region and region.get("width", 0) > 100:
            measured = auto_calibrate_pixels_per_mickey(sct, region)

        if measured is not None:
            px_per_mickey = measured
            source = "auto_measured"
        else:
            px_per_mickey = _pixels_per_mickey_from_formula(cfg, dpi=800)
            source = "formula_estimate"
            log.warning(
                "[CALIB] A usar estimativa (scale=%d, DPI=800 assumido). "
                "Para calibração exacta: define o DPI nas preferências.",
                cfg["mouse_scale"],
            )

    # Derivar mouse_360_counts da medição (para os sweeps de 90°/150°)
    # degrees_per_mickey = px_per_mickey × fov_h / screen_w  (aproximação linear)
    # mouse_360_counts = 360 / degrees_per_mickey
    fov  = cfg["fov_h_deg"]
    sw   = cfg["screen_w"]
    if px_per_mickey > 0 and fov > 0 and sw > 0:
        mouse_360 = int(round(360.0 * sw / (px_per_mickey * fov)))
    else:
        mouse_360 = 6300

    log.info(
        "[CALIB] px/mickey=%.4f | mouse_360=%d | FOV=%.1f° | %dx%d | fonte=%s",
        px_per_mickey, mouse_360, fov, sw, cfg["screen_h"], source,
    )

    return CalibrationResult(
        pixels_per_mickey = px_per_mickey,
        mouse_360_counts  = mouse_360,
        fov_h_deg         = fov,
        screen_w          = sw,
        screen_h          = cfg["screen_h"],
        mouse_scale       = cfg["mouse_scale"],
        source            = source,
    )


@dataclass
class MoveCommand:
    delta_mickeys: int
    is_sweep: bool


# ─── Configuração de OCR por Servidor ─────────────────────────────────────────

@dataclass
class OcrConfig:
    """
    Configuração de OCR por servidor — valores relativos (0.0–1.0).
    Em produção: recebida via session_data (stdin / API).
    Em dev: valores do Atlantic RP com imagem natural (sem threshold destrutivo).
    """
    crop_top:      float = 0.94
    crop_bottom:   float = 1.0
    crop_left:     float = 0.15
    crop_right:    float = 0.45
    upscale:       int   = 1       # 1x dá 99% confiança e poupa CPU
    threshold:     int   = 150
    use_threshold: bool  = False   # False por defeito: evita inverter/destruir fundo dinâmico
    invert:        bool  = False   # False por defeito: evita ambiente preto ruidoso
    blur:          int   = 0


def build_ocr_config_from_session(session_data: Dict[str, Any]) -> OcrConfig:
    """
    Constrói OcrConfig a partir dos dados de sessão recebidos via stdin (API).
    Se ocr_config não existir (dev ou servidor antigo), usa defaults do Atlantic RP.
    """
    raw  = session_data.get("ocr_config") or {}
    crop = raw.get("crop", {})
    pre  = raw.get("preprocessing", {})
    return OcrConfig(
        crop_top      = float(crop.get("top",          0.94)),
        crop_bottom   = float(crop.get("bottom",       1.0)),
        crop_left     = float(crop.get("left",         0.15)),
        crop_right    = float(crop.get("right",        0.45)),
        upscale       = int(pre.get("upscale",         1)),
        threshold     = int(pre.get("threshold",       150)),
        use_threshold = bool(pre.get("use_threshold",  False)),
        invert        = bool(pre.get("invert",         False)),
        blur          = int(pre.get("blur",            0)),
    )


def preprocess_for_ocr(frame: np.ndarray, cfg: OcrConfig) -> np.ndarray:
    """
    Aplica crop relativo ao frame da janela.
    Se use_threshold=False, entrega a imagem limpa e natural ao RapidOCR,
    evitando que o ambiente 3D fique preto ou com artefactos ruidosos.
    """
    h, w = frame.shape[:2]
    y1 = max(0, int(h * cfg.crop_top))
    y2 = min(h, int(h * cfg.crop_bottom))
    x1 = max(0, int(w * cfg.crop_left))
    x2 = min(w, int(w * cfg.crop_right))
    roi = frame[y1:y2, x1:x2] if (y2 > y1 and x2 > x1) else frame.copy()

    # Upscale apenas se configurado > 1
    if cfg.upscale > 1:
        roi = cv2.resize(roi, None, fx=cfg.upscale, fy=cfg.upscale,
                         interpolation=cv2.INTER_CUBIC)

    # Imagem natural direta (RapidOCR trabalha com BGR nativo e lida com fundos dinâmicos)
    if not cfg.use_threshold and not cfg.invert and cfg.blur <= 0:
        return roi

    # Pré-processamento legado / opcional apenas se explicitamente configurado no servidor
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY) if len(roi.shape) == 3 else roi.copy()

    if cfg.blur > 0:
        k = cfg.blur if cfg.blur % 2 == 1 else cfg.blur + 1
        gray = cv2.GaussianBlur(gray, (k, k), 0)

    if cfg.use_threshold:
        _, gray = cv2.threshold(gray, cfg.threshold, 255, cv2.THRESH_BINARY)

    if cfg.invert:
        gray = cv2.bitwise_not(gray)

    return gray


def extract_actions_number(text: str) -> Optional[int]:
    """
    Extrai com precisão o número de ações restantes do texto lido pelo OCR.
    Filtra ruído, variantes ortográficas e previne captura de dígitos de 'raza0'.
    """
    if not text:
        return None

    clean = re.sub(r"\s+", " ", text).strip()

    # Padrão 1: "Ações/Acoes [algo] restantes [separador] <NUMERO>"
    # Aceita variações como "Acoes restantes: 640", "Acoesrestantes:638", "Acoesirestantes: 638"
    # E para no delimitador "/" de "Razao"
    m = re.search(
        r"(?:ac[oõóe]+[a-z]*\s*)?restantes?\s*[:\-\s]?\s*(\d{1,5})(?:\s*[/]|\s|$)",
        clean,
        re.IGNORECASE,
    )
    if m:
        return int(m.group(1))

    # Padrão 2: Apenas "restantes [delimitador] <NUMERO>"
    m = re.search(
        r"restantes?\s*[:\-\s]?\s*(\d{1,5})",
        clean,
        re.IGNORECASE,
    )
    if m:
        return int(m.group(1))

    # Padrão 3: Antes da barra "/" de Razão: ex. "... 638 / Razao"
    m = re.search(
        r"\b(\d{1,5})\s*[/]\s*[Rr]az[aão0]",
        clean,
    )
    if m:
        return int(m.group(1))

    return None


shutdown_event = threading.Event()
stop_inputs_event = threading.Event()
_target_game_window: int = 0
_global_stop_reason = "SHUTDOWN"
_goal_action_to_run: Optional[str] = None
bot_active = threading.Event()
is_moving_camera = threading.Event()
is_sprinting = threading.Event()
is_focus_paused = threading.Event()


class LatestQueue:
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
move_queue = queue.Queue(maxsize=4)
# Instância global partilhada do Tracker (acessível por inference_thread e control_thread)
tracker = TargetTracker()
# Fila de frames para OCR — alimentada pelo capture_thread a 2 FPS (partilha de frame, sem captura extra)
ocr_frame_queue = LatestQueue()

# Watchdog de inatividade OCR para desbloqueio anti-stuck
unstick_requested = threading.Event()
shared_ocr_state = {
    "last_actions": None,
    "last_progress_time": None,
    "initial_actions": None,
    "latest_frame": None,
}

# ─── Telemetria & Eventos de Sessão em Tempo Real (Timeline) ───────────────────
telemetry_queue = queue.Queue(maxsize=400)
telemetry_config = {
    "api_url": "",
    "access_token": "",
    "session_id": "",
}
_is_clean_shutdown = False
_crash_reported = False
_active_model: Any = None


def evict_resources_from_ram():
    """
    Descarrega o modelo YOLO ONNX e limpa buffers de memória/VRAM imediatamente.
    Garante que o PC do utilizador fica 100% desimpedido antes de despachar eventos finais.
    """
    global _active_model
    try:
        if _active_model is not None:
            del _active_model
            _active_model = None
    except Exception:
        pass

    for q_obj in (capture_queue, result_queue, ocr_frame_queue):
        try:
            while not q_obj._q.empty():
                q_obj._q.get_nowait()
        except Exception:
            pass
    for q in (move_queue, telemetry_queue):
        try:
            while not q.empty():
                q.get_nowait()
        except Exception:
            pass
    gc.collect()


def kill_game_processes(hwnd: int = 0):
    """
    Termina imediatamente todos os processos do FiveM e GTA V com máxima robustez.
    Se o HWND for fornecido, encerra o processo alvo diretamente por PID.
    """
    try:
        if hwnd and win32gui.IsWindow(hwnd):
            try:
                _, pid = win32process.GetWindowThreadProcessId(hwnd)
                if pid > 0:
                    subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
            except Exception:
                pass
        subprocess.run(["taskkill", "/F", "/T", "/IM", "FiveM.exe"], capture_output=True)
        subprocess.run(["taskkill", "/F", "/T", "/IM", "GTA5.exe"], capture_output=True)
        subprocess.run(["taskkill", "/F", "/T", "/FI", "IMAGENAME eq FiveM*"], capture_output=True)
        subprocess.run(["taskkill", "/F", "/T", "/FI", "IMAGENAME eq GTA5*"], capture_output=True)
    except Exception as e:
        log.error("[GOAL_ERROR] Falha ao terminar processos: %s", e)


def compute_target_datetime(time_str: str) -> Optional[datetime]:
    """
    Calcula a próxima ocorrência do horário HH:MM especificado.
    Se o horário já tiver passado hoje, agenda para o dia seguinte (rollover de meia-noite).
    Retorna None se a string ou formato forem inválidos.
    """
    if not time_str or not isinstance(time_str, str):
        return None
    time_str = time_str.strip()
    match = re.match(r"^(\d{1,2}):(\d{2})$", time_str)
    if not match:
        return None
    try:
        hours = int(match.group(1))
        minutes = int(match.group(2))
        if not (0 <= hours <= 23 and 0 <= minutes <= 59):
            return None
        now = datetime.now()
        target = now.replace(hour=hours, minute=minutes, second=0, microsecond=0)
        if target <= now:
            target += timedelta(days=1)
        return target
    except Exception:
        return None


_session_concluded = threading.Event()


def send_session_conclusion(
    session_data: Optional[Dict[str, Any]],
    screenshot_b64: Optional[str],
    actions_done: int,
    remaining: int,
    duration_seconds: int,
    goal_action: str,
    notify_discord: bool,
    status: str = "concluida",
    reason: str = "",
):
    """
    Comunica a conclusão da sessão à API e envia resumo para o Discord.
    Protegido por Event atómico para garantir no máximo um envio por execução.
    """
    if _session_concluded.is_set():
        return
    _session_concluded.set()

    api_url = (session_data or {}).get("api_url", "")
    session_id = (session_data or {}).get("session_id", "")
    access_token = (session_data or {}).get("access_token", "")

    if api_url and session_id and access_token:
        try:
            conclude_url = f"{api_url.rstrip('/')}/cliente/sessoes/{session_id}/concluir"
            payload = {
                "screenshot_b64": screenshot_b64 if notify_discord else None,
                "actions_done": actions_done,
                "remaining": remaining,
                "duration_seconds": duration_seconds,
                "exit_action": goal_action,
                "notify_discord": notify_discord,
                "status": status,
                "reason": reason,
            }
            req = urllib.request.Request(
                conclude_url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {access_token}",
                    "User-Agent": "VaiVarrerBot/2.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                res_code = resp.getcode()
                log.info("[GOAL] Conclusao comunicada com sucesso a API (HTTP %d).", res_code)
                print("[GOAL] Resumo de sessao e screenshot enviados para o Discord com sucesso.", flush=True)
        except Exception as e:
            log.error("[GOAL_ERROR] Falha ao comunicar conclusao a API: %s", e)
            print(f"[GOAL_ERROR] Falha ao comunicar conclusao a API: {e}", flush=True)
    else:
        log.warning("[GOAL] Parametros de API em falta (api_url=%s, session_id=%s)", bool(api_url), bool(session_id))


def _notify_screenshot_error(request_id: str, error_msg: str, session_data: Optional[Dict[str, Any]] = None):
    try:
        api_url = telemetry_config.get("api_url") or (session_data or {}).get("api_url", "")
        session_id = telemetry_config.get("session_id") or (session_data or {}).get("session_id", "")
        token = telemetry_config.get("access_token") or (session_data or {}).get("access_token", "")
        if not api_url or not session_id or not token:
            return
        endpoint = f"{api_url.rstrip('/')}/cliente/sessoes/{session_id}/screenshot"
        payload = json.dumps({
            "requestId": request_id,
            "error": error_msg[:200],
        }).encode("utf-8")
        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}",
                "User-Agent": "VaiVarrerBot-Screenshot/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5.0) as _:
            pass
    except Exception:
        pass


def handle_take_screenshot(request_id: str, session_data: Optional[Dict[str, Any]] = None):
    """
    Captura e codifica em JPEG otimizado o frame atual em memoria e despacha para a API.
    Reutiliza o frame em memoria do capture_thread com resolucao controlada para upload rapido.
    """
    t_start = time.time()
    try:
        log.info("[SCREENSHOT] Pedido %s recebido, a processar captura...", request_id[:8])
        frame = shared_ocr_state.get("latest_frame")
        if frame is None:
            with mss.mss() as sct:
                monitor = sct.monitors[1] if len(sct.monitors) > 1 else sct.monitors[0]
                img = sct.grab(monitor)
                raw = np.frombuffer(img.raw, dtype=np.uint8).reshape((img.height, img.width, 4))
                frame = cv2.cvtColor(raw, cv2.COLOR_BGRA2BGR)

        h, w = frame.shape[:2]
        target_w, target_h = w, h
        max_width = 1280
        if w > max_width:
            scale = float(max_width) / float(w)
            target_w = max_width
            target_h = int(h * scale)
            frame_to_encode = cv2.resize(frame, (target_w, target_h), interpolation=cv2.INTER_AREA)
        else:
            frame_to_encode = frame

        # Qualidade 60 mantem legibilidade total no admin e reduz o payload base64 para ~80-120KB
        success, buffer = cv2.imencode(".jpg", frame_to_encode, [cv2.IMWRITE_JPEG_QUALITY, 60])
        if not success:
            log.error("[SCREENSHOT_ERROR] Falha na compressao JPEG do frame")
            _notify_screenshot_error(request_id, "Falha na compressao JPEG do frame", session_data)
            return

        screenshot_b64 = base64.b64encode(buffer).decode("utf-8")

        api_url = telemetry_config.get("api_url") or (session_data or {}).get("api_url", "")
        session_id = telemetry_config.get("session_id") or (session_data or {}).get("session_id", "")
        token = telemetry_config.get("access_token") or (session_data or {}).get("access_token", "")

        if not api_url or not session_id or not token:
            log.warning("[SCREENSHOT] Parametros de sessao em falta para envio do print")
            _notify_screenshot_error(request_id, "Parametros de sessao em falta", session_data)
            return

        endpoint = f"{api_url.rstrip('/')}/cliente/sessoes/{session_id}/screenshot"
        payload = json.dumps({
            "requestId": request_id,
            "screenshot_b64": screenshot_b64,
            "width": target_w,
            "height": target_h,
        }).encode("utf-8")

        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}",
                "User-Agent": "VaiVarrerBot-Screenshot/1.0",
            },
            method="POST",
        )

        sent = False
        for attempt in range(2):
            try:
                with urllib.request.urlopen(req, timeout=12.0) as resp:
                    dur = time.time() - t_start
                    log.info("[SCREENSHOT] Captura enviada com sucesso em %.2fs (HTTP %d)", dur, resp.getcode())
                    sent = True
                    break
            except Exception as send_err:
                if attempt == 0:
                    log.warning("[SCREENSHOT] Tentativa 1 falhou: %s - a tentar novamente...", send_err)
                    time.sleep(0.5)
                else:
                    raise send_err
    except Exception as e:
        log.error("[SCREENSHOT_ERROR] Falha ao processar ou enviar captura de ecra: %s", e)
        _notify_screenshot_error(request_id, f"Falha no cliente: {e}", session_data)


def start_stdin_command_listener(session_data: Optional[Dict[str, Any]] = None):
    def _listener():
        while not shutdown_event.is_set():
            try:
                line = sys.stdin.buffer.readline()
                if not line:
                    break
                line_str = line.decode("utf-8").strip()
                if not line_str:
                    continue
                cmd_obj = json.loads(line_str)
                cmd_type = cmd_obj.get("cmd") or cmd_obj.get("type")
                if cmd_type == "TAKE_SCREENSHOT":
                    req_id = cmd_obj.get("requestId") or cmd_obj.get("request_id")
                    if req_id:
                        threading.Thread(
                            target=handle_take_screenshot,
                            args=(req_id, session_data),
                            daemon=True,
                            name="screenshot_worker",
                        ).start()
                elif cmd_type == "ADMIN_STOP":
                    execute_action = bool(cmd_obj.get("execute_action", False))
                    reason = cmd_obj.get("reason", "Interrompido remotamente pelo Administrador")
                    log.info("[ADMIN_STOP] Ordem recebida via stdin (execute_action=%s): %s", execute_action, reason)
                    stop_inputs_event.set()
                    bot_active.clear()
                    is_sprinting.clear()
                    release_all_keys()
                    if execute_action:
                        user_settings = (session_data or {}).get("user_settings") or {}
                        goal_action = user_settings.get("goalAction") or user_settings.get("goal_action") or "f8_quit"
                        execute_system_exit_action(goal_action)
                    shutdown_event.set()
                    break
            except Exception as e:
                log.warning("[COMMAND_ERROR] Erro ao ler comando do stdin: %s", e)

    t = threading.Thread(target=_listener, daemon=True, name="stdin_commands")
    t.start()


def execute_system_exit_action(action: str):
    """
    Executa a ação de saída configurada pelo utilizador com máxima fiabilidade e sem ruído.
    Garante execução completa na thread principal, sem interferência de listeners de teclas.
    """
    global _target_game_window
    if not action:
        return
    log.info("[GOAL] Ação de saída solicitada: %s", action)
    stop_inputs_event.set()
    bot_active.clear()
    is_sprinting.clear()
    release_all_keys()

    if action == "close_game":
        try:
            log.info("[GOAL] A forçar encerramento dos processos do FiveM / GTA V...")
            kill_game_processes(_target_game_window)
            log.info("[GOAL] Processos do FiveM / GTA V encerrados com sucesso.")
        except Exception as e:
            log.error("[GOAL_ERROR] Falha ao terminar processos do jogo: %s", e)
    elif action == "f8_quit":
        try:
            log.info("[GOAL] A executar saída limpa via consola F8 do FiveM...")
            # 1. Garantir paragem de inputs e libertação total de teclas
            time.sleep(0.3)

            # 2. Localizar e trazer a janela do FiveM para primeiro plano se conhecida
            if not _target_game_window or not win32gui.IsWindow(_target_game_window):
                _target_game_window = find_game_window()
            if _target_game_window and win32gui.IsWindow(_target_game_window):
                force_foreground_window(_target_game_window)
                time.sleep(0.35)

            # 3. Pressionar F8 para abrir a consola CEF do FiveM
            tap_key_vk_scan(VK_F8, SCANCODE_F8, duration=0.08)

            # 4. Aguardar que a consola CEF do FiveM abra e ganhe foco no campo de texto (~0.85s)
            time.sleep(0.85)

            # 5. Limpar qualquer texto residual que possa estar no campo de input da consola
            for _ in range(5):
                tap_key_vk_scan(VK_BACK, SCANCODE_BACK, duration=0.03)
                time.sleep(0.03)

            # 6. Digitar 'quit' com Virtual Keys e Scancodes sincronizados (sem conflitos)
            for vk, sc in (
                (VK_Q, SCANCODE_Q),
                (VK_U, SCANCODE_U),
                (VK_I, SCANCODE_I),
                (VK_T, SCANCODE_T),
            ):
                tap_key_vk_scan(vk, sc, duration=0.04)
                time.sleep(0.06)

            # 7. Pausa para o CEF registar o texto completo no input antes do Enter
            time.sleep(0.2)

            # 8. Pressionar Enter robusto (VK_RETURN + SCANCODE_ENTER)
            tap_key_vk_scan(VK_RETURN, SCANCODE_ENTER, duration=0.06)
            time.sleep(0.4)
            # Segundo toque no Enter de confirmação caso o primeiro tenha coincidido com transição de foco
            tap_key_vk_scan(VK_RETURN, SCANCODE_ENTER, duration=0.06)

            # 9. Aguardar encerramento natural do FiveM (até 4.0s)
            closed = False
            t_end = time.perf_counter() + 4.0
            while time.perf_counter() < t_end:
                if _target_game_window and not win32gui.IsWindow(_target_game_window):
                    closed = True
                    break
                time.sleep(0.3)

            # 10. Fallback de segurança se o FiveM ainda permanecer aberto
            if not closed:
                log.info("[GOAL] FiveM ainda em execução após F8 quit. A aplicar encerramento de segurança (taskkill)...")
                kill_game_processes(_target_game_window)
            else:
                log.info("[GOAL] FiveM encerrado com sucesso via consola F8.")
        except Exception as e:
            log.error("[GOAL_ERROR] Falha no comando f8_quit: %s", e)
            kill_game_processes(_target_game_window)
    elif action == "shutdown_pc":
        try:
            log.info("[GOAL] A agendar encerramento do computador...")
            subprocess.run(["shutdown", "/s", "/t", "10", "/c", "VaiVarrer: Meta atingida. O computador vai desligar."], capture_output=True)
        except Exception as e:
            log.error("[GOAL_ERROR] Falha ao agendar encerramento do PC: %s", e)
    elif action == "suspend_pc":
        try:
            log.info("[GOAL] A colocar o computador em suspensão...")
            time.sleep(0.5)
            ctypes.windll.PowrProf.SetSuspendState(0, 1, 0)
        except Exception as e:
            log.error("[GOAL_ERROR] Falha ao suspender PC: %s", e)
    elif action == "lock_windows":
        try:
            log.info("[GOAL] A bloquear sessão do Windows...")
            ctypes.windll.user32.LockWorkStation()
        except Exception as e:
            log.error("[GOAL_ERROR] Falha ao bloquear sessão do Windows: %s", e)
    elif action == "stop_agent":
        log.info("[GOAL] Agente parado. Jogo permanece em execução.")


def init_telemetry(api_url: str, access_token: str, session_id: str):
    if api_url:
        telemetry_config["api_url"] = api_url.rstrip("/")
    if access_token:
        telemetry_config["access_token"] = access_token
    if session_id:
        telemetry_config["session_id"] = session_id
        log.info("[INFO] Telemetria de sessão ligada: %s", telemetry_config["session_id"])


def emit_event(tipo: str, meta: Optional[Dict[str, Any]] = None):
    if not telemetry_config["session_id"] or not telemetry_config["api_url"]:
        return
    try:
        telemetry_queue.put_nowait({
            "tipo": tipo,
            "meta": meta or {},
            "ts": time.time(),
        })
    except queue.Full:
        pass


def emit_event_sync(tipo: str, meta: Optional[Dict[str, Any]] = None, timeout: float = 3.0) -> bool:
    """Envio síncrono e prioritário — ideal para falhas críticas, exceções e encerramento imprevisto."""
    if tipo == "BOT_CRASH":
        global _crash_reported
        _crash_reported = True
    api_url = telemetry_config.get("api_url", "")
    session_id = telemetry_config.get("session_id", "")
    token = telemetry_config.get("access_token", "")
    if not api_url or not session_id:
        return False
    try:
        endpoint = f"{api_url}/cliente/sessoes/{session_id}/events"
        now_ts = time.time()
        ts_iso = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(now_ts)) + f".{int((now_ts % 1) * 1000):03d}Z"
        payload = json.dumps({
            "tipo": tipo,
            "meta": meta or {},
            "ts": ts_iso,
        }).encode("utf-8")
        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}",
                "User-Agent": "VaiVarrerBot-Telemetry/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout) as _:
            return True
    except urllib.error.HTTPError as e:
        if e.code == 410 and tipo not in ("BOT_STOP", "SESSION_STOP", "BOT_CRASH"):
            sys.stderr.write("[ADMIN_STOP] Sessão interrompida remotamente pelo Administrador.\n")
            release_all_keys()
            shutdown_event.set()
        return False
    except Exception as e:
        sys.stderr.write(f"[TELEMETRY_SYNC_ERROR] Falha ao despachar evento síncrono: {e}\n")
        return False


def _send_telemetry_payload(ev: Dict[str, Any]):
    try:
        api_url = telemetry_config.get("api_url", "")
        session_id = telemetry_config.get("session_id", "")
        token = telemetry_config.get("access_token", "")

        if not api_url or not session_id:
            return

        endpoint = f"{api_url}/cliente/sessoes/{session_id}/events"
        ev_ts = ev.get("ts", time.time())
        ts_iso = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(ev_ts)) + f".{int((ev_ts % 1) * 1000):03d}Z"
        payload = json.dumps({
            "tipo": ev["tipo"],
            "meta": ev["meta"],
            "ts": ts_iso,
        }).encode("utf-8")

        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}",
                "User-Agent": "VaiVarrerBot-Telemetry/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=3.0) as _:
            pass
    except urllib.error.HTTPError as e:
        if e.code == 410 and ev.get("tipo") not in ("BOT_STOP", "SESSION_STOP", "BOT_CRASH"):
            sys.stderr.write("[ADMIN_STOP] Sessão interrompida remotamente pelo Administrador.\n")
            release_all_keys()
            shutdown_event.set()
    except Exception:
        pass


def telemetry_worker_thread():
    while not shutdown_event.is_set():
        try:
            ev = telemetry_queue.get(timeout=0.2)
            if ev:
                _send_telemetry_payload(ev)
        except queue.Empty:
            continue
        except Exception:
            pass

    # Despachar eventos remanescentes na fila antes do encerramento da thread
    while not telemetry_queue.empty():
        try:
            ev = telemetry_queue.get_nowait()
            if ev:
                _send_telemetry_payload(ev)
        except queue.Empty:
            break
        except Exception:
            pass


class TelemetryLogHandler(logging.Handler):
    """Encaminha mensagens de erro e avisos críticos do bot para a telemetria do backend (Timeline)."""
    def emit(self, record):
        try:
            if record.name.startswith("urllib") or "telemetry" in record.name.lower():
                return

            if record.levelno >= logging.ERROR:
                msg = self.format(record)
                emit_event("BOT_ERROR", {
                    "level": record.levelname,
                    "logger": record.name,
                    "message": msg,
                })
            elif record.levelno >= logging.WARNING:
                lower_msg = record.getMessage().lower()
                if "heartbeat" in record.name.lower() or "conexão" in lower_msg or "connection" in lower_msg or "http" in lower_msg:
                    msg = self.format(record)
                    emit_event("BOT_WARNING", {
                        "level": record.levelname,
                        "logger": record.name,
                        "message": msg,
                    })
        except Exception:
            pass


def uncaught_exception_handler(exc_type, exc_value, exc_tb):
    """Captura exceções globais não tratadas e regista o crash detalhado no backend."""
    if issubclass(exc_type, (KeyboardInterrupt, SystemExit)):
        sys.__excepthook__(exc_type, exc_value, exc_tb)
        return

    tb_lines = traceback.format_exception(exc_type, exc_value, exc_tb)
    tb_str = "".join(tb_lines)
    sys.stderr.write(f"[CRASH_EXCEPTION]\n{tb_str}\n")

    emit_event_sync("BOT_CRASH", {
        "error_type": exc_type.__name__,
        "error_message": str(exc_value),
        "traceback": tb_str[-4000:],
        "detected_by": "python_excepthook",
    }, timeout=3.0)

    sys.__excepthook__(exc_type, exc_value, exc_tb)


sys.excepthook = uncaught_exception_handler


def atexit_handler():
    reset_high_res_timer()
    global _is_clean_shutdown, _crash_reported
    if not _is_clean_shutdown and not _crash_reported and telemetry_config.get("session_id"):
        try:
            emit_event_sync("BOT_CRASH", {
                "reason": "unexpected_process_exit",
                "detected_by": "python_atexit",
            }, timeout=2.0)
        except Exception:
            pass


atexit.register(atexit_handler)

# Instalar o handler no logger do bot
log.addHandler(TelemetryLogHandler())


# ─── Desencriptação do Modelo 100% em RAM & Handshake Seguro ───────────────────

def decrypt_model_in_memory(session_key_b64: str, payload_b64: str, prefer_gpu: bool = False) -> Any:
    session_key = base64.b64decode(session_key_b64)
    raw_payload = base64.b64decode(payload_b64)
    nonce = raw_payload[:12]
    ciphertext = raw_payload[12:]

    aesgcm = AESGCM(session_key)
    decrypted = aesgcm.decrypt(nonce, ciphertext, None)

    log.info("[INFO] Modelo em formato ONNX detetado. A inicializar com ONNX Runtime em RAM...")
    model = OnnxYoloModel(decrypted, prefer_gpu=prefer_gpu)
    del decrypted, session_key, raw_payload
    gc.collect()
    return model


def load_session_and_model_from_stdin(prefer_gpu: bool = False) -> Tuple[Any, Dict[str, Any]]:
    print("[LOADING] A aguardar credenciais de sessão...", flush=True)
    log.info("[INFO] A aguardar payload encriptado via stdin...")
    try:
        raw = sys.stdin.buffer.readline()
        if not raw:
            sys.stderr.write("[MODEL_ERROR] Stream stdin vazio ou fechado.\n")
            sys.exit(3)
        data = json.loads(raw.decode("utf-8"))

        # Inicializar telemetria o mais cedo possível com as credenciais recebidas
        init_telemetry(
            data.get("api_url", ""),
            data.get("access_token", ""),
            data.get("session_id", ""),
        )

        session_key = data.get("session_key")
        payload = data.get("payload")
        if not session_key or not payload:
            sys.stderr.write("[MODEL_ERROR] Payload ou chave de sessão em falta no stdin.\n")
            emit_event_sync("BOT_CRASH", {"reason": "missing_payload_or_key"}, timeout=2.0)
            sys.exit(3)

        # Paralelizar validação de licença com carregamento e desencriptação do modelo em RAM
        license_exc = []
        def _verify():
            try:
                verify_license_or_exit(
                    data.get("license_key", ""),
                    data.get("api_url", ""),
                    data.get("hwid", ""),
                )
            except SystemExit as se:
                license_exc.append(se.code)
            except Exception as e:
                license_exc.append(e)

        lic_thread = threading.Thread(target=_verify, daemon=True, name="lic_verify")
        lic_thread.start()

        # Permitir ativação de GPU via user_settings ou argumento global
        user_settings = data.get("user_settings") or {}
        use_gpu = prefer_gpu or bool(user_settings.get("enableGpu", False))

        try:
            print("[LOADING] A desencriptar modelo de IA em RAM...", flush=True)
            model = decrypt_model_in_memory(session_key, payload, prefer_gpu=use_gpu)
            log.info("[SUCESSO] Modelo desencriptado 100% em RAM.")
        except Exception as e:
            log.warning("[AVISO] Falha ao desencriptar modelo da sessão remota (%s). A recorrer ao modelo integrado de contingência...", e)
            model, _ = load_model_dev(prefer_gpu=use_gpu)

        lic_thread.join(timeout=10.0)
        if license_exc:
            code = license_exc[0] if isinstance(license_exc[0], int) else 2
            sys.exit(code)

        return model, data
    except json.JSONDecodeError as e:
        sys.stderr.write(f"[MODEL_ERROR] Formato JSON inválido recebido via stdin: {e}\n")
        sys.exit(3)
    except Exception as e:
        sys.stderr.write(f"[MODEL_ERROR] Erro ao processar payload do stdin: {e}\n")
        sys.exit(3)


def load_model_dev(prefer_gpu: bool = False) -> Tuple[Any, Dict[str, Any]]:
    # DEV_MODEL_PATH primeiro — garante que o modelo selecionado tem prioridade
    dev_names = [DEV_MODEL_PATH, "best.onnx", "atlantic_v2.onnx"]
    candidates = []
    base_dirs = [
        os.path.dirname(__file__),
        os.path.dirname(sys.executable),
        os.path.expandvars(r"%LOCALAPPDATA%\VaiVarrer\bin"),
        os.getcwd(),
        os.path.join(os.getcwd(), "vaivarrer-desktop", "python"),
    ]
    for d in base_dirs:
        for name in dev_names:
            candidates.append(os.path.join(d, name))

    model_path = None
    for c in candidates:
        if c and os.path.exists(c):
            model_path = c
            break

    if not model_path:
        sys.stderr.write("[MODEL_ERROR] Nenhum modelo local .onnx (best.onnx ou atlantic_v2.onnx) encontrado para modo dev.\n")
        sys.exit(3)

    log.info("[INFO] A carregar modelo dev ONNX: %s", model_path)
    model = OnnxYoloModel(model_path, prefer_gpu=prefer_gpu)
    return model, {
        "api_url": "",
        "license_key": "dev",
        "access_token": "",
        "server_id": "dev",
        "hwid": "dev-hwid",
        "user_settings": {
            "cameraSensitivity": "normal",
            "pauseOnAltTab": True,
            "emergencyKey": "Q",
        },
    }


# ─── Validação de HWID, Licença & Heartbeat ───────────────────────────────────

def get_hwid(hwid_hint: str = "") -> str:
    if hwid_hint and str(hwid_hint).strip() and str(hwid_hint).lower() not in ("", "none", "to be filled by o.e.m.", "desktop-unknown"):
        return str(hwid_hint).strip()
    return "desktop-unknown"


def verify_license_or_exit(license_key: str, api_url: str, hwid: str = ""):
    if not license_key or not api_url:
        return
    print("[LOADING] A validar licença com o servidor...", flush=True)
    endpoint = f"{api_url.rstrip('/')}/auth/license/verify"
    clean_hwid = get_hwid(hwid)
    payload = json.dumps({"chave": license_key, "hwid": clean_hwid}).encode()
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
                reason = body.get("reason", "Licença rejeitada ou expirada.")
                sys.stderr.write(f"[LICENSE_ERROR] {reason}\n")
                sys.exit(2)
    except urllib.error.HTTPError as e:
        sys.stderr.write(f"[LICENSE_ERROR] Licença rejeitada pelo servidor: HTTP {e.code}\n")
        sys.exit(2)
    except Exception as e:
        sys.stderr.write(f"[LICENSE_ERROR] Falha na validação da licença: {e}\n")
        sys.exit(2)
    log.info("[SUCESSO] Licença validada com sucesso.")


def heartbeat_thread(license_key: str, api_url: str, server_id: str, access_token: str, hwid: str = ""):
    if not api_url or not server_id or not license_key:
        return
    INTERVAL = 15  # Ciclo acelerado de salvaguarda (15s) para deteção fiável de paragem administrativa
    endpoint = f"{api_url.rstrip('/')}/models/{server_id}/heartbeat"
    clean_hwid = get_hwid(hwid)
    payload = json.dumps({"chave": license_key, "hwid": clean_hwid}).encode()

    headers = {
        "Content-Type": "application/json",
        "User-Agent": "VaiVarrerBot/2.0",
    }
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"

    while not shutdown_event.wait(INTERVAL):
        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = json.loads(resp.read().decode())
                if not body.get("alive"):
                    reason = body.get("reason", "Sessão revogada ou expirada pelo servidor.")
                    if "Administrador" in reason or "ADMIN_STOP" in reason:
                        sys.stderr.write(f"[ADMIN_STOP] {reason}\n")
                    else:
                        sys.stderr.write(f"[LICENSE_ERROR] {reason}\n")
                    release_all_keys()
                    shutdown_event.set()
                    return
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                err_text = ""
                try:
                    err_body = json.loads(e.read().decode())
                    err_text = err_body.get("reason", "")
                except Exception:
                    pass
                if "Administrador" in err_text or "ADMIN_STOP" in err_text:
                    sys.stderr.write("[ADMIN_STOP] Sessão interrompida remotamente pelo Administrador.\n")
                else:
                    sys.stderr.write("[LICENSE_ERROR] Licença expirada ou inválida no servidor.\n")
                release_all_keys()
                shutdown_event.set()
                return
            log.warning("[AVISO] [HEARTBEAT] Erro HTTP %d na verificação de sessão - nova tentativa em %ds.", e.code, INTERVAL)
        except Exception:
            log.warning("[AVISO] [HEARTBEAT] Falha na verificação de sessão - nova tentativa em %ds.", INTERVAL)


# ─── Janela de Jogo & Verificação de Ecrã Inteiro Exclusivo ────────────────────

def find_game_window() -> int:
    found = []

    def enum_cb(hwnd, _):
        if win32gui.IsWindowVisible(hwnd):
            title = win32gui.GetWindowText(hwnd)
            cls_name = win32gui.GetClassName(hwnd)
            if "grcWindow" in cls_name or "FiveM" in title or "Grand Theft Auto" in title:
                found.append((hwnd, title, cls_name))
        return True

    win32gui.EnumWindows(enum_cb, None)

    if found:
        for hwnd, title, _ in found:
            if "FiveM" in title or "Grand Theft Auto" in title:
                return hwnd
        return found[0][0]
    return 0


def get_client_rect_screen(hwnd):
    try:
        pt = win32gui.ClientToScreen(hwnd, (0, 0))
        cr = win32gui.GetClientRect(hwnd)
        return pt[0], pt[1], cr[2], cr[3]
    except Exception:
        return 0, 0, 1920, 1080


def check_fivem_screen_type() -> Tuple[bool, str]:
    paths_to_check = [
        os.path.expandvars(r"%APPDATA%\CitizenFX\gta5_settings.xml"),
        os.path.expandvars(r"%USERPROFILE%\Documents\Rockstar Games\GTA V\settings.xml"),
    ]

    for config_path in paths_to_check:
        if os.path.exists(config_path):
            try:
                tree = ET.parse(config_path)
                root = tree.getroot()
                video = root.find("video")
                if video is not None:
                    windowed_elem = video.find("Windowed")
                    if windowed_elem is not None:
                        val = windowed_elem.get("value")
                        if val == "0":
                            return True, "Ecrã Inteiro Exclusivo (Windowed=0)"
                        elif val == "1":
                            return False, (
                                "O FiveM está em modo 'Janela' (Windowed=1).\n"
                                "Muda no FiveM para 'Ecrã Inteiro' (Fullscreen) para evitar bloqueio pelo anti-cheat."
                            )
                        elif val == "2":
                            return False, (
                                "O FiveM está em modo 'Janela Sem Bordas' (Windowed=2).\n"
                                "Para a movimentação funcionar, vai a: ESC -> Definições -> Gráficos -> Tipo de Ecrã -> Seleciona 'Ecrã Inteiro' (Exclusive Fullscreen)."
                            )
            except Exception as e:
                log.warning("[AVISO] Falha ao ler XML de configurações: %s", e)

    return True, "Ficheiro XML de configurações não encontrado (assumindo compatível)"


# ─── Worker Threads ───────────────────────────────────────────────────────────

def spam_e_key():
    while not shutdown_event.is_set() and not stop_inputs_event.is_set():
        if bot_active.wait(timeout=0.1):
            if stop_inputs_event.is_set() or shutdown_event.is_set():
                break
            tap_key(SCANCODE_E, duration=0.015)
            time.sleep(SPAM_E_INTERVAL)


def spam_space_key():
    """Salta apenas quando bot_active está ativo (TRACKING com alvo confirmado).
    Implementação original simples: o gate bot_active garante que o personagem
    nunca salta enquanto parado ou em sweep — só enquanto a correr para um alvo."""
    while not shutdown_event.is_set() and not stop_inputs_event.is_set():
        if bot_active.wait(timeout=0.1):
            if stop_inputs_event.is_set() or shutdown_event.is_set():
                break
            if not is_focus_paused.is_set():
                tap_key(SCANCODE_SPACE, duration=0.03)
            time.sleep(SPAM_SPACE_INTERVAL)


def mouse_move_thread():
    while not shutdown_event.is_set() and not stop_inputs_event.is_set():
        try:
            cmd: MoveCommand = move_queue.get(timeout=0.05)
            if stop_inputs_event.is_set() or shutdown_event.is_set():
                break
            if not cmd:
                continue

            if cmd.is_sweep:
                # Descarta sweeps stale que ficaram na queue antes de entrar em TRACKING.
                # Segunda linha de defesa (a primeira é o flush em control_thread).
                if bot_active.is_set():
                    continue

                is_moving_camera.set()
                t_sweep_start = time.perf_counter()
                smooth_mouse_turn(cmd.delta_mickeys, steps=6, delay_per_step=SWEEP_STEP_DELAY)
                time.sleep(0.04)   # Pausa pós-sweep para o jogo processar o movimento
                is_moving_camera.clear()
                dur_ms = int(round((time.perf_counter() - t_sweep_start) * 1000))
                emit_event("SWEEP_END", {"duration_ms": dur_ms, "mickeys": cmd.delta_mickeys})
            else:
                send_mouse_relative(cmd.delta_mickeys, 0)

        except queue.Empty:
            continue
        except Exception as e:
            log.error("[MOUSE_ERROR] %s", e)


def capture_thread(region_func):
    frame_counter = 0
    last_ocr_push_time = 0.0  # gate para OCR a 2 FPS sem captura extra
    cached_region = None
    last_region_check = 0.0
    try:
        with mss.mss() as sct:
            while not shutdown_event.is_set() and not stop_inputs_event.is_set():
                try:
                    t_start = time.perf_counter()

                    if cached_region is None or (t_start - last_region_check) >= 2.0:
                        cached_region = region_func()
                        last_region_check = t_start

                    region = cached_region
                    if not region or region["width"] <= 100 or region["height"] <= 100:
                        cached_region = None
                        time.sleep(0.05)
                        continue

                    img = sct.grab(region)
                    # Zero-copy view direta no buffer raw do MSS (534x mais rápido que np.array(img))
                    raw_view = np.frombuffer(img.raw, dtype=np.uint8).reshape((img.height, img.width, 4))
                    frame = cv2.cvtColor(raw_view, cv2.COLOR_BGRA2BGR)
                    shared_ocr_state["latest_frame"] = frame
                    frame_counter += 1

                    ts = time.perf_counter()

                    # YOLO: recebe todos os frames (30 FPS)
                    capture_queue.put(
                        FrameData(frame=frame, frame_id=frame_counter, timestamp=ts)
                    )

                    # OCR: partilha o mesmo frame a cada OCR_INTERVAL segundos
                    # Alimenta o OCR regularmente para leitura em tempo real das ações restantes
                    if (ts - last_ocr_push_time) >= OCR_INTERVAL:
                        ocr_frame_queue.put(
                            FrameData(frame=frame, frame_id=frame_counter, timestamp=ts)
                        )
                        last_ocr_push_time = ts

                    elapsed = time.perf_counter() - t_start
                    if elapsed < CAPTURE_INTERVAL:
                        time.sleep(CAPTURE_INTERVAL - elapsed)
                except Exception as e:
                    log.error("[CAPTURE_ERROR] Erro na captura de frame: %s", e)
                    time.sleep(0.1)
    except Exception as e:
        log.exception("[FATAL_CAPTURE_ERROR] Falha ao inicializar mss: %s", e)


def ocr_thread(ocr_cfg: OcrConfig, is_dev: bool = False, session_data: Optional[Dict[str, Any]] = None):
    """
    Thread de OCR independente — lê frames de ocr_frame_queue a cada ~4s.
    Reutiliza frames capturados pelo capture_thread (sem captura extra).
    Avalia em tempo real metas de colheita/varrimento e ações de saída configuradas.
    """
    # Parâmetros de metas & saída configuradas pelo utilizador
    user_settings = (session_data or {}).get("user_settings") or {}
    goal_type = user_settings.get("goalType", "complete")
    goal_value = int(user_settings.get("goalValue", 0) or 0)
    goal_time_str = user_settings.get("goalTime") or user_settings.get("goal_time") or "02:00"
    target_dt = compute_target_datetime(goal_time_str) if goal_type == "time" else None
    goal_action = user_settings.get("goalAction") or user_settings.get("goal_action") or "f8_quit"
    if goal_action in ("close_game", "suspend_pc"):
        goal_action = "f8_quit"
    notify_discord = bool(user_settings.get("notifyDiscord", True))

    if goal_type == "time" and target_dt is not None:
        log.info(
            "[INFO] Meta de horário ativada: Parar às %s (agendado para %s) | Ação: %s | Discord: %s",
            goal_time_str,
            target_dt.strftime("%Y-%m-%d %H:%M:%S"),
            goal_action,
            notify_discord,
        )

    ocr_engine = None
    try:
        from rapidocr_onnxruntime import RapidOCR
        # det_limit_side_len=320 acelera deteção no banner HUD de 4.4s para 0.75s (6x mais rápido)
        ocr_engine = RapidOCR(det_limit_side_len=320)
        log.info("[INFO] Motor OCR RapidOCR inicializado em segundo plano (otimizado).")
    except Exception as e:
        log.warning("[AVISO] OCR não disponível: %s", e)

    if ocr_engine is None and goal_type != "time":
        log.warning("[AVISO] Motor OCR indisponível e meta não requer agendamento temporal. Thread de OCR terminada.")
        return

    initial_actions: Optional[int] = None
    saw_remaining_one = False
    frames_missing_after_one = 0
    session_start_time = time.perf_counter()

    # Inicializar baseline de tempo do progresso
    shared_ocr_state["last_progress_time"] = time.perf_counter()

    last_value: Optional[int] = None
    save_counter = 0

    # Criar pasta de debug em modo dev
    if is_dev and ocr_engine is not None:
        _script_dir = os.path.dirname(os.path.abspath(__file__))
        debug_dir = os.path.join(_script_dir, "ocr_debug")
        os.makedirs(debug_dir, exist_ok=True)
        print(f"[DEV] OCR debug frames a ser guardados em: {debug_dir}", flush=True)

    while not shutdown_event.is_set():
        data = None
        try:
            data = ocr_frame_queue.get(timeout=1.0)
        except queue.Empty:
            data = None
        except Exception as e:
            log.error("[OCR_ERROR] %s", e)
            shutdown_event.wait(2.0)
            continue

        value: Optional[int] = None
        full_text = ""

        if data is not None and ocr_engine is not None:
            try:
                # Pré-processar diretamente a partir do frame da janela (crop único e otimizado)
                processed = preprocess_for_ocr(data.frame, ocr_cfg)

                if is_dev:
                    save_counter += 1
                    ts_str = f"{save_counter:05d}"
                    cv2.imwrite(os.path.join(debug_dir, f"{ts_str}_processed.png"), processed)

                result, _ = ocr_engine(processed, use_cls=False)

                if result:
                    full_text = " ".join(line[1] for line in result)
                    if is_dev:
                        print(f"[DEV][OCR] raw text: {repr(full_text)}", flush=True)
                else:
                    full_text = ""
                    if is_dev:
                        print("[DEV][OCR] nenhum texto detetado", flush=True)

                value = extract_actions_number(full_text)
            except Exception as e:
                log.error("[OCR_ERROR] Erro durante o processamento do frame: %s", e)

        now_ocr = time.perf_counter()
        goal_triggered = False
        goal_reason = ""

        # 1. Meta temporal (independente de deteção de texto no jogo)
        if goal_type == "time" and target_dt is not None:
            if datetime.now() >= target_dt:
                goal_triggered = True
                goal_reason = f"Horário programado atingido ({goal_time_str})"

        # 2. Atualização de progresso e metas baseadas em texto OCR
        if not goal_triggered:
            if value is not None:
                if initial_actions is None:
                    initial_actions = value
                    shared_ocr_state["initial_actions"] = value

                if shared_ocr_state["last_progress_time"] is None:
                    shared_ocr_state["last_progress_time"] = now_ocr
                elif shared_ocr_state["last_actions"] is not None and value < shared_ocr_state["last_actions"]:
                    shared_ocr_state["last_progress_time"] = now_ocr

                shared_ocr_state["last_actions"] = value

                if value != last_value:
                    print(f"[OCR] Ações restantes: {value}", flush=True)
                    emit_event("ACTIONS_UPDATE", {
                        "remaining": value,
                        "previous": last_value,
                        "raw_text": full_text[:120],
                    })
                    last_value = value

                if value == 1:
                    saw_remaining_one = True
                    frames_missing_after_one = 0

                if goal_type in ("none", "disabled", "off", "time"):
                    pass
                elif goal_type == "stop_at_one" and value <= 1:
                    goal_triggered = True
                    goal_reason = "Margem de seguranca (1 tarefa restante)"
                elif goal_type == "complete" and value == 0:
                    goal_triggered = True
                    goal_reason = "Conclusao de todas as tarefas (0 restantes)"
                elif goal_type == "count" and initial_actions is not None:
                    done = initial_actions - value
                    if done >= goal_value:
                        goal_triggered = True
                        goal_reason = f"Meta de contagem atingida ({done}/{goal_value})"
                    elif value <= 1:
                        goal_triggered = True
                        goal_reason = f"Fim de servico atingido ({done} concluidas)"
                elif goal_type == "remaining":
                    if value <= goal_value:
                        goal_triggered = True
                        goal_reason = f"Limite restante alcancado ({value} <= {goal_value})"
            else:
                if saw_remaining_one and goal_type == "complete":
                    frames_missing_after_one += 1
                    if frames_missing_after_one >= 2:
                        goal_triggered = True
                        goal_reason = "Servico finalizado com sucesso"

        if goal_triggered:
            if goal_type == "complete" and frames_missing_after_one >= 2:
                actions_done = initial_actions if initial_actions is not None else 1
                final_remaining = 0
            elif goal_type == "time":
                actions_done = (initial_actions - last_value) if (initial_actions is not None and last_value is not None) else 0
                final_remaining = last_value if last_value is not None else 0
            else:
                actions_done = (initial_actions - value) if (initial_actions is not None and value is not None) else 0
                final_remaining = value if value is not None else 0

            log.info("[GOAL] Meta atingida: %s. A finalizar sessao com seguranca...", goal_reason)
            print(f"[GOAL] Meta atingida: {goal_reason}", flush=True)

            # 1. Parar todos os inputs imediatamente
            global _global_stop_reason, _goal_action_to_run
            _global_stop_reason = f"GOAL_{goal_reason}"
            _goal_action_to_run = goal_action
            stop_inputs_event.set()
            bot_active.clear()
            is_sprinting.clear()
            release_all_keys()

            while not move_queue.empty():
                try:
                    move_queue.get_nowait()
                except Exception:
                    break

            time.sleep(0.08)
            release_all_keys()

            # 2. Codificar screenshot 1:1 nativo da janela se notificação Discord ativa
            screenshot_b64 = None
            frame_for_shot = data.frame if (data is not None and getattr(data, "frame", None) is not None) else shared_ocr_state.get("latest_frame")
            if notify_discord and frame_for_shot is not None:
                try:
                    success, buffer = cv2.imencode(".jpg", frame_for_shot, [cv2.IMWRITE_JPEG_QUALITY, 85])
                    if success:
                        screenshot_b64 = base64.b64encode(buffer).decode("utf-8")
                except Exception as e:
                    log.error("[GOAL_ERROR] Falha ao codificar printscreen: %s", e)

            # 3. Enviar conclusão para API / Discord com printscreen 1:1 ANTES de qualquer encerramento
            send_session_conclusion(
                session_data=session_data,
                screenshot_b64=screenshot_b64,
                actions_done=actions_done,
                remaining=final_remaining,
                duration_seconds=int(time.perf_counter() - session_start_time),
                goal_action=goal_action,
                notify_discord=notify_discord,
            )

            # 4. Descarregar recursos pesados de memória/VRAM imediatamente
            if ocr_engine is not None:
                del ocr_engine
                ocr_engine = None
            evict_resources_from_ram()

            # 5. Emitir som triunfal de meta
            notify_sound("goal", block=True)
            time.sleep(0.1)

            # 6. Despertar a thread principal para executar a ação de saída configurada
            shutdown_event.set()
            break

        # Watchdog Anti-Stuck: 60s sem redução de ações dispara sinal de desbloqueio (apenas com OCR ativo)
        if shared_ocr_state["last_progress_time"] is not None:
            elapsed_without_progress = now_ocr - shared_ocr_state["last_progress_time"]
            if elapsed_without_progress >= STUCK_TIMEOUT_SEC:
                log.warning("[ANTI-STUCK] Inatividade de %.1fs sem progresso detetada pelo OCR! A solicitar manobra de evasão...", elapsed_without_progress)
                unstick_requested.set()
                shared_ocr_state["last_progress_time"] = now_ocr

        # Aguardar até à próxima verificação, encurtando o intervalo se o horário estiver próximo
        sleep_duration = 3.5
        if goal_type == "time" and target_dt is not None:
            secs_until_target = (target_dt - datetime.now()).total_seconds()
            if secs_until_target > 0:
                sleep_duration = min(3.5, max(0.05, secs_until_target))
            else:
                sleep_duration = 0.05

        shutdown_event.wait(sleep_duration)


def inference_thread(model):
    while not shutdown_event.is_set() and not stop_inputs_event.is_set():
        try:
            data: FrameData = capture_queue.get(timeout=0.010)
            if stop_inputs_event.is_set() or shutdown_event.is_set():
                break
            if not data:
                continue

            if time.perf_counter() - data.timestamp > FRAME_STALE_SEC:
                continue

            orig_h, orig_w = data.frame.shape[:2]
            scale = FRAME_SCALE
            small_frame = cv2.resize(
                data.frame, (0, 0), fx=scale, fy=scale, interpolation=cv2.INTER_LINEAR
            )
            raw_detections = model.predict_raw(
                small_frame, conf=CONFIDENCE_THRESHOLD, iou=YOLO_IOU, scale=scale
            )

            best_target = tracker.select_best_target(raw_detections, orig_w, orig_h)

            result_queue.put(
                InferenceResult(
                    target=best_target,
                    frame_w=orig_w,
                    frame_h=orig_h,
                    timestamp=data.timestamp,
                    frame_id=data.frame_id,
                )
            )

        except queue.Empty:
            continue
        except Exception as e:
            log.error("[INFERENCE_ERROR] Erro na inferência YOLO: %s", e)
            time.sleep(0.01)


def control_thread(target_window: int = 0, calib: Optional["CalibrationResult"] = None, session_data: Optional[Dict[str, Any]] = None):
    state = "SEARCHING"
    search_step_index = 0
    clean_frames_count = 0
    coast_start_time = 0.0
    control_start_time = time.perf_counter()
    relocate_count = 0
    MAX_RELOCATIONS = 30  # 30 × ~26s por ciclo completo ≈ ~13 min máximo sem encontrar alvo
    sprinting_active = False
    last_aim_log_time = 0.0
    last_focus_check_time = 0.0
    is_paused_focus = False
    target: Optional[TargetInfo] = None

    # Calibração com fallback seguro se não foi fornecida
    px_per_mickey  = calib.pixels_per_mickey if calib else 0.10
    mouse_360      = calib.mouse_360_counts  if calib else 6300

    def set_sprint(enable: bool):
        nonlocal sprinting_active
        if enable and not sprinting_active:
            send_keyboard(SCANCODE_W, is_release=False)
            send_keyboard(SCANCODE_LSHIFT, is_release=False)
            sprinting_active = True
            is_sprinting.set()
            emit_event("SPRINT_START", {"yaw_deg": round(target.yaw_angle_deg, 1) if target else 0.0})
        elif not enable and sprinting_active:
            send_keyboard(SCANCODE_W, is_release=True)
            send_keyboard(SCANCODE_LSHIFT, is_release=True)
            sprinting_active = False
            is_sprinting.clear()
            emit_event("SPRINT_END", {})

    while not shutdown_event.is_set() and not stop_inputs_event.is_set():
        try:
            if stop_inputs_event.is_set():
                break
            now = time.perf_counter()

            if target_window > 0:
                if (now - last_focus_check_time) >= 0.10:
                    last_focus_check_time = now
                    try:
                        active_fg = win32gui.GetForegroundWindow()
                    except Exception:
                        active_fg = target_window

                    if not is_paused_focus and active_fg != target_window:
                        is_paused_focus = True
                        is_focus_paused.set()
                        set_sprint(False)
                        bot_active.clear()
                        send_keyboard(SCANCODE_W, is_release=True)
                        send_keyboard(SCANCODE_LSHIFT, is_release=True)
                        notify_sound("pause")
                        log.info("[STATUS] PAUSED: Jogo em segundo plano (Alt-Tab)")
                        print("[STATUS] PAUSED", flush=True)
                        emit_event("BOT_PAUSED_FOCUS_LOST", {"reason": "alt_tab"})
                    elif is_paused_focus and active_fg == target_window:
                        log.info("[STATUS] FiveM em foco. A aguardar 1.0s para estabilizar o ecrã exclusivo...")
                        time.sleep(1.0)
                        try:
                            if win32gui.GetForegroundWindow() != target_window:
                                continue
                        except Exception:
                            pass
                        is_paused_focus = False
                        is_focus_paused.clear()
                        state = "SEARCHING"
                        clean_frames_count = 0
                        search_step_index = 0
                        tracker.reset()
                        notify_sound("resume")
                        log.info("[STATUS] RESUMED: Jogo recuperou o foco")
                        print("[STATUS] RESUMED", flush=True)
                        emit_event("BOT_RESUMED_FOCUS_REGAINED", {})

            if is_paused_focus:
                time.sleep(0.08)
                continue

            if unstick_requested.is_set():
                unstick_requested.clear()
                log.info("[ANTI-STUCK] Inatividade de 60s detetada pelo OCR! A virar %+.0f° para descolar...", UNSTICK_TURN_DEG)
                set_sprint(False)
                bot_active.clear()
                tracker.reset()
                state = "SEARCHING"
                clean_frames_count = 0
                search_step_index = 0

                emit_event("BOT_UNSTICK", {
                    "angle_deg": UNSTICK_TURN_DEG,
                    "mickeys": UNSTICK_TURN_MICKEYS,
                    "reason": "ocr_inactivity_60s",
                    "last_actions": shared_ocr_state.get("last_actions"),
                })

                try:
                    move_queue.put(
                        MoveCommand(delta_mickeys=UNSTICK_TURN_MICKEYS, is_sweep=True),
                        timeout=0.2,
                    )
                except queue.Full:
                    pass
                time.sleep(0.05)
                continue

            res: InferenceResult = result_queue.get(timeout=0.03)
            if not res:
                continue

            if time.perf_counter() - res.timestamp > RESULT_STALE_SEC:
                continue

            target = res.target
            now = time.perf_counter()

            if target is not None:
                clean_frames_count = 0

                if state != "TRACKING":
                    state = "TRACKING"
                    search_step_index = 0
                    relocate_count = 0  # Alvo encontrado — reset do contador de reposicionamento

                    # Flush de sweeps pendentes na queue — elimina flicks ao entrar em TRACKING
                    flushed = 0
                    while not move_queue.empty():
                        try:
                            move_queue.get_nowait()
                            flushed += 1
                        except queue.Empty:
                            break
                    if flushed:
                        log.debug("[CTRL] %d sweep(s) stale descartados ao entrar em TRACKING", flushed)

                    emit_event("TARGET_LOCKED", {
                        "confidence": round(target.confidence, 3),
                        "yaw_deg":    round(target.yaw_angle_deg, 1),
                    })
                    log.info(
                        "[INFO] Alvo bloqueado (Conf: %.2f | Yaw: %+.1f°) - A iniciar aproximação...",
                        target.confidence,
                        target.yaw_angle_deg,
                    )

                bot_active.set()

                turn_mickeys = calculate_aimbot_mickeys(
                    target.target_x, res.frame_w, px_per_mickey
                )
                if turn_mickeys != 0:
                    try:
                        move_queue.put_nowait(
                            MoveCommand(delta_mickeys=turn_mickeys, is_sweep=False)
                        )
                    except queue.Full:
                        pass

                    if (now - last_aim_log_time) >= 0.5:
                        emit_event("AIM_CORRECTION", {
                            "mickeys": turn_mickeys,
                            "yaw_deg": round(target.yaw_angle_deg, 1),
                        })
                        last_aim_log_time = now

                # Histerese no sprint: ativa dentro do cone, desativa só fora do cone alargado
                if abs(target.yaw_angle_deg) <= SPRINT_CONE_DEG:
                    set_sprint(True)
                elif abs(target.yaw_angle_deg) > SPRINT_RELEASE_CONE_DEG:
                    set_sprint(False)

            else:
                # COASTING restaurado de v0.1.19: mantém sprint 0.35s após perder alvo
                if state == "TRACKING":
                    state = "COASTING"
                    coast_start_time = now
                    emit_event("TARGET_LOST", {})
                    log.info("[INFO] Ponto recolhido. A manter avanço %.2fs...", COAST_DURATION)

                if state == "COASTING":
                    if (now - coast_start_time) > COAST_DURATION:
                        state = "SEARCHING"
                        set_sprint(False)
                        bot_active.clear()
                        clean_frames_count = 0
                        search_step_index = 0
                        log.info("[INFO] A iniciar varrimento 360°...")

                if state == "SEARCHING":
                    if is_moving_camera.is_set():
                        continue

                    clean_frames_count += 1

                    if clean_frames_count >= SCAN_CONFIRMATION_FRAMES:
                        step_angle_deg = SEARCH_PATTERN_STEPS[search_step_index]
                        step_mickeys   = int(round((step_angle_deg / 360.0) * mouse_360))

                        emit_event("SWEEP_START", {
                            "step":        search_step_index + 1,
                            "total_steps": len(SEARCH_PATTERN_STEPS),
                            "angle_deg":   step_angle_deg,
                            "mickeys":     step_mickeys,
                        })

                        log.info(
                            "[INFO] Setor livre (%d frames). Passo %d/%d: Virar %+.0f°",
                            clean_frames_count,
                            search_step_index + 1,
                            len(SEARCH_PATTERN_STEPS),
                            step_angle_deg,
                        )

                        try:
                            move_queue.put(
                                MoveCommand(delta_mickeys=step_mickeys, is_sweep=True),
                                timeout=0.1,
                            )
                        except queue.Full:
                            pass

                        search_step_index = (search_step_index + 1) % len(SEARCH_PATTERN_STEPS)
                        clean_frames_count = 0

                        # Pausa entre sweeps consecutivos — deixa o jogo processar o movimento
                        time.sleep(INTER_SWEEP_PAUSE)

                        if search_step_index == 0:
                            relocate_count += 1
                            log.info(
                                "[INFO] Rotação 360° completa sem alvos. A avançar 0.45s para explorar nova área... (tentativa %d/%d)",
                                relocate_count, MAX_RELOCATIONS,
                            )
                            emit_event("SWEEP_RELOCATE", {"count": relocate_count, "max": MAX_RELOCATIONS})

                            # ── Guarda anti-loop infinito ──────────────────────────────────────────
                            # Se o bot fez MAX_RELOCATIONS 360° completos sem encontrar nenhum alvo,
                            # significa que o utilizador saiu da área de jogo (fora do jail/mapa)
                            # ou o modelo não consegue detetar os objetos nesta localização.
                            # Parar imediatamente para evitar ban por movimento suspeito contínuo.
                            if relocate_count >= MAX_RELOCATIONS:
                                log.warning(
                                    "[ANTI-LOOP] %d reposicionamentos consecutivos sem alvo. "
                                    "Jogador provavelmente fora da zona de jogo. A parar o agente e executar acao final...",
                                    relocate_count,
                                )
                                global _global_stop_reason
                                _global_stop_reason = "TIMEOUT_MAX_RELOCATIONS"
                                stop_inputs_event.set()
                                bot_active.clear()
                                is_sprinting.clear()
                                release_all_keys()

                                while not move_queue.empty():
                                    try:
                                        move_queue.get_nowait()
                                    except Exception:
                                        break

                                emit_event_sync("TIMEOUT", {
                                    "reason": "max_relocations_exceeded",
                                    "relocations": relocate_count,
                                    "friendly_error": (
                                        f"Bot parado após {relocate_count} rotações 360° sem encontrar alvos. "
                                        "O jogador pode estar fora da área de jogo."
                                    ),
                                })

                                # Capturar screenshot para envio no resumo e Discord
                                screenshot_b64 = None
                                frame_for_shot = shared_ocr_state.get("latest_frame")
                                user_settings = (session_data or {}).get("user_settings") or {}
                                notify_discord = bool(user_settings.get("notifyDiscord", True))
                                goal_action = user_settings.get("goalAction") or user_settings.get("goal_action") or "f8_quit"
                                if goal_action in ("close_game", "suspend_pc"):
                                    goal_action = "f8_quit"

                                if frame_for_shot is not None:
                                    try:
                                        success, buffer = cv2.imencode(".jpg", frame_for_shot, [cv2.IMWRITE_JPEG_QUALITY, 85])
                                        if success:
                                            screenshot_b64 = base64.b64encode(buffer).decode("utf-8")
                                    except Exception as e:
                                        log.error("[STUCK_ERROR] Falha ao codificar printscreen: %s", e)

                                initial_act = shared_ocr_state.get("initial_actions")
                                last_act = shared_ocr_state.get("last_actions")
                                actions_done = 0
                                if initial_act is not None and last_act is not None:
                                    actions_done = max(0, initial_act - last_act)
                                rem_val = last_act if last_act is not None else 0

                                send_session_conclusion(
                                    session_data=session_data,
                                    screenshot_b64=screenshot_b64,
                                    actions_done=actions_done,
                                    remaining=rem_val,
                                    duration_seconds=int(time.perf_counter() - control_start_time),
                                    goal_action=goal_action,
                                    notify_discord=notify_discord,
                                    status="preso",
                                    reason=f"Interrompido por inatividade / sem alvos visíveis após {relocate_count} rotações.",
                                )

                                evict_resources_from_ram()
                                execute_system_exit_action(goal_action)
                                shutdown_event.set()
                                break

                            # Avança sem ativar bot_active/is_sprinting — garante que spam_space_key
                            # não dispara um salto enquanto apenas a reposicionar (sem alvo confirmado)
                            send_keyboard(SCANCODE_W, is_release=False)
                            time.sleep(RELOCATE_STEP_SEC)
                            send_keyboard(SCANCODE_W, is_release=True)
                            time.sleep(0.04)

        except queue.Empty:
            continue
        except Exception as e:
            log.error("[CONTROL_ERROR] Erro na thread de controlo: %s", e)
            time.sleep(0.05)

    set_sprint(False)
    bot_active.clear()
    is_sprinting.clear()
    release_all_keys()


_SOUND_CACHE: Dict[str, bytes] = {}

def _build_sound_wav(samples: List[float], sample_rate: int = 44100) -> bytes:
    n_samples = len(samples)
    buf = io.BytesIO()
    buf.write(b"RIFF")
    buf.write(struct.pack("<I", 36 + n_samples * 2))
    buf.write(b"WAVEfmt ")
    buf.write(struct.pack("<IHHIIHH", 16, 1, 1, sample_rate, sample_rate * 2, 2, 16))
    buf.write(b"data")
    buf.write(struct.pack("<I", n_samples * 2))
    for s in samples:
        val = int(max(min(s, 1.0), -1.0) * 32767)
        buf.write(struct.pack("<h", val))
    return buf.getvalue()

def _synth_chime(notes: List[Tuple[float, float, float, List[Tuple[float, float]]]], total_duration: float, volume: float = 0.32) -> bytes:
    sample_rate = 44100
    n_total = int(sample_rate * total_duration)
    samples = [0.0] * n_total
    for f, start_t, dur_t, harmonics in notes:
        start_idx = int(start_t * sample_rate)
        n_note = int(dur_t * sample_rate)
        for i in range(n_note):
            idx = start_idx + i
            if idx >= n_total:
                break
            t = i / sample_rate
            att = min(1.0, t / 0.005)
            decay = math.exp(-t * (18.0 / max(0.01, dur_t)))
            env = att * decay * volume
            val = 0.0
            for mult, weight in harmonics:
                val += weight * math.sin(2.0 * math.pi * (f * mult) * t)
            samples[idx] += val * env
    return _build_sound_wav(samples, sample_rate)

def _get_sound_bytes(event_type: str) -> Optional[bytes]:
    if event_type in _SOUND_CACHE:
        return _SOUND_CACHE[event_type]
    try:
        harmonics_warm = [(1.0, 0.72), (2.0, 0.20), (3.0, 0.08)]
        harmonics_soft = [(1.0, 0.85), (2.0, 0.15)]
        if event_type == "start":
            wav = _synth_chime([(587.33, 0.0, 0.09, harmonics_warm), (880.0, 0.06, 0.15, harmonics_warm)], 0.24, volume=0.32)
        elif event_type == "pause":
            wav = _synth_chime([(440.0, 0.0, 0.05, harmonics_soft), (329.63, 0.04, 0.10, harmonics_soft)], 0.16, volume=0.22)
        elif event_type == "resume":
            wav = _synth_chime([(523.25, 0.0, 0.05, harmonics_warm), (783.99, 0.04, 0.12, harmonics_warm)], 0.18, volume=0.30)
        elif event_type == "stop":
            wav = _synth_chime([(659.25, 0.0, 0.07, harmonics_warm), (440.0, 0.05, 0.14, harmonics_warm)], 0.21, volume=0.28)
        elif event_type == "goal":
            wav = _synth_chime([
                (523.25, 0.00, 0.09, harmonics_warm),
                (659.25, 0.07, 0.10, harmonics_warm),
                (783.99, 0.14, 0.12, harmonics_warm),
                (1046.50, 0.22, 0.24, harmonics_warm),
            ], 0.50, volume=0.34)
        else:
            return None
        _SOUND_CACHE[event_type] = wav
        return wav
    except Exception:
        return None

def _prewarm_sound_cache():
    """Pré-aquecimento de todos os áudios sintetizados em RAM durante o arranque (latência 0ms)."""
    for evt in ("start", "pause", "resume", "stop", "goal"):
        _get_sound_bytes(evt)

_prewarm_sound_cache()

def notify_sound(event_type: str, block: bool = False):
    """
    Toca feedback acústico nativo de estúdio (PCM WAV 44.1kHz) diretamente na placa de som do utilizador:
    - 'start': Acorde suave de sino cristalino ao entrar em [READY]
    - 'stop': Tom harmónico suave descendente ao parar
    - 'pause': Tom abafado e subtil de unfocus ao perder foco (Alt-Tab)
    - 'resume': Duplo tom harmónico nítido ao recuperar foco no FiveM
    - 'goal': Fanfarra harmónica ascendente de conclusão da meta da sessão
    """
    def _play_internal():
        try:
            import winsound
            data = _get_sound_bytes(event_type)
            if data:
                # winsound.PlaySound com SND_MEMORY não suporta SND_ASYNC em Python (dispara RuntimeError).
                # Como _play_internal corre na sua própria daemon thread (quando block=False),
                # a reprodução com SND_MEMORY é 100% assíncrona para a thread principal e não introduz qualquer lag.
                # SND_NODEFAULT garante que o Windows NUNCA substitui o áudio pelo 'ding' padrão do SO.
                winsound.PlaySound(data, winsound.SND_MEMORY | winsound.SND_NODEFAULT)
                return
        except Exception as e:
            log.debug("[AUDIO] Erro ao reproduzir som sintetizado: %s", e)

        # Fallback acústico para bips com frequências harmónicas dedicadas (evita totalmente o MessageBeep do Windows)
        try:
            import winsound
            if event_type in ("start", "resume"):
                winsound.Beep(988, 80)
                winsound.Beep(1318, 120)
            elif event_type in ("stop", "pause"):
                winsound.Beep(784, 90)
                winsound.Beep(523, 140)
            elif event_type == "goal":
                winsound.Beep(523, 70)
                winsound.Beep(659, 70)
                winsound.Beep(784, 70)
                winsound.Beep(1046, 140)
        except Exception:
            pass

    if block:
        _play_internal()
    else:
        threading.Thread(target=_play_internal, daemon=True, name=f"notify_sound_{event_type}").start()


RESERVED_EMERGENCY_KEYS = {
    "W", "A", "S", "D", "E", "SPACE", "SHIFT", "LSHIFT", "RSHIFT",
    "CONTROL", "CTRL", "ALT", "TAB", "ENTER", "RETURN", "ESCAPE", "ESC", "F8"
}


def parse_virtual_key(key_str: str) -> Tuple[int, str]:
    """Converte nome de tecla legível para código de tecla virtual (VK_*) do Windows."""
    if not key_str:
        return 0x51, "Q"
    clean = str(key_str).strip().upper()
    if clean in RESERVED_EMERGENCY_KEYS:
        log.warning("[AVISO] Tecla de emergência '%s' é reservada para operação do bot. A usar 'Q'.", clean)
        return 0x51, "Q"
    if clean.startswith("F") and clean[1:].isdigit():
        fn_num = int(clean[1:])
        if 1 <= fn_num <= 12 and fn_num != 8:
            return 0x70 + (fn_num - 1), clean
    if len(clean) == 1:
        code = ord(clean)
        if (0x30 <= code <= 0x39) or (0x41 <= code <= 0x5A):
            return code, clean
    special_keys = {
        "END": 0x23,
        "PAUSE": 0x13,
        "HOME": 0x24,
        "INSERT": 0x2D,
        "DELETE": 0x2E,
    }
    if clean in special_keys:
        return special_keys[clean], clean
    return 0x51, "Q"


# ─── Ponto de Entrada Principal ───────────────────────────────────────────────

def main():
    global _active_model, _target_game_window, _global_stop_reason, _goal_action_to_run, _is_clean_shutdown
    set_dpi_awareness()
    set_high_res_timer()

    # Ceder prioridade ao jogo — o bot nunca deve competir com o GTA V pelo CPU
    try:
        BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
        ctypes.windll.kernel32.SetPriorityClass(
            ctypes.windll.kernel32.GetCurrentProcess(),
            BELOW_NORMAL_PRIORITY_CLASS,
        )
    except Exception:
        pass

    parser = argparse.ArgumentParser(description="VaiVarrer Bot - Produção")
    parser.add_argument("--dev", action="store_true", help="Ativar modo de desenvolvimento local")
    parser.add_argument("--debug", action="store_true", help="Ativar logging de depuração")
    parser.add_argument("--hwnd", type=int, default=0, help="HWND da janela alvo")
    parser.add_argument("--gpu", action="store_true", help="Ativar aceleração neural por GPU (DirectML)")
    args = parser.parse_args()

    if args.debug:
        log.setLevel(logging.DEBUG)

    is_dev = DEV_MODE or args.dev
    # Por padrão, CPU-only conforme configurado; GPU é ativável via flag --gpu ou variável de ambiente
    prefer_gpu = bool(args.gpu or os.environ.get("VAIVARRER_USE_GPU", "").lower() in ("1", "true"))

    # 1. Carregar Modelo IA & Dados de Sessão
    if is_dev:
        model, session_data = load_model_dev(prefer_gpu=prefer_gpu)
    else:
        model, session_data = load_session_and_model_from_stdin(prefer_gpu=prefer_gpu)

    global _active_model
    _active_model = model

    start_stdin_command_listener(session_data)

    # 2. Localizar Janela do Jogo (prioridade: janela selecionada pelo utilizador no Wails)
    print("[LOADING] A associar à janela do jogo...", flush=True)
    target_hwnd = args.hwnd or session_data.get("target_hwnd")
    if target_hwnd and win32gui.IsWindow(int(target_hwnd)):
        target_window = int(target_hwnd)
        window_title = win32gui.GetWindowText(target_window)
        log.info("[INFO] Janela de jogo ligada (selecionada no Wails): HWND=%d (%s)", target_window, window_title)
    else:
        log.info("[INFO] A procurar a janela do FiveM / GTA V...")
        target_window = find_game_window()

        if not target_window:
            log.warning("[AVISO] Janela do FiveM não encontrada de imediato. A tentar janela ativa...")
            time.sleep(1)
            target_window = win32gui.GetForegroundWindow()

        if not target_window:
            if is_dev:
                log.warning("[DEV] Nenhuma janela de jogo encontrada. A usar janela do ecrã principal para teste dev.")
                target_window = win32gui.GetDesktopWindow()
            else:
                sys.stderr.write("[WINDOW_ERROR] Nenhuma janela do FiveM / GTA V encontrada aberta.\n")
                _crash_reported = True
                sys.exit(6)

        window_title = win32gui.GetWindowText(target_window) if target_window else "Desktop"
        log.info("[INFO] Janela de jogo ligada: HWND=%d (%s)", target_window, window_title)
        global _target_game_window
        _target_game_window = target_window

    # 3. Verificação de Ecrã Inteiro Exclusivo (Windowed=0)
    is_screen_ok, screen_msg = check_fivem_screen_type()
    if not is_screen_ok:
        if is_dev:
            log.warning("[DEV] [SCREEN_WARNING] %s (ignorado em modo dev)", screen_msg)
        else:
            sys.stderr.write(f"[SCREEN_ERROR] {screen_msg}\n")
            _crash_reported = True
            sys.exit(10)

    log.info("[SUCESSO] Modo de ecrã verificado: %s", screen_msg)

    def get_region():
        try:
            x, y, w, h = get_client_rect_screen(target_window)
            return {"top": y, "left": x, "width": w, "height": h}
        except Exception:
            return None

    # 4. Iniciar Threads de Operação
    print("[LOADING] A iniciar threads e captura de ecrã...", flush=True)
    init_telemetry(
        session_data.get("api_url", ""),
        session_data.get("access_token", ""),
        session_data.get("session_id", ""),
    )

    # Configuração de OCR — lida do session_data (API) ou defaults Atlantic RP em dev
    ocr_cfg = build_ocr_config_from_session(session_data)

    user_settings = session_data.get("user_settings") or {}

    # Tecla de paragem
    emergency_key = user_settings.get("emergencyKey", "Q")
    vk_stop, stop_key_name = parse_virtual_key(emergency_key)
    log.info("[INFO] Tecla de paragem de emergência: %s", stop_key_name)

    # Calibração de rato — antes de iniciar as threads
    print("[LOADING] A calibrar sensibilidade do rato...", flush=True)
    calib: Optional[CalibrationResult] = None
    try:
        with mss.mss() as _sct_calib:
            _region_calib = get_region()
            calib = detect_calibration(session_data, _sct_calib, _region_calib)

        # cameraSensitivity mapeia para o ganho do P-controller (AIMBOT_GAIN).
        # slow/normal/fast controla quão rápido o bot "cola" no alvo — não o hard cap.
        # MAX_AIM_STEP fica sempre em 120 (protecção anti-flick, não aggressividade).
        cam_sens  = user_settings.get("cameraSensitivity", "normal")
        gain_map  = {"slow": 0.25, "normal": 0.40, "fast": 0.60}
        global AIMBOT_GAIN, UNSTICK_TURN_MICKEYS
        AIMBOT_GAIN = gain_map.get(cam_sens, 0.40)
        UNSTICK_TURN_MICKEYS = int(round((UNSTICK_TURN_DEG / 360.0) * calib.mouse_360_counts))
        log.info(
            "[INFO] Sensibilidade: %s | AIMBOT_GAIN=%.2f | UNSTICK=%d mickeys | px/mickey=%.4f",
            cam_sens, AIMBOT_GAIN, UNSTICK_TURN_MICKEYS, calib.pixels_per_mickey,
        )
    except Exception as e:
        log.error("[CALIB] Falha na calibração, a usar defaults: %s", e)


    threads = [
        threading.Thread(target=capture_thread, args=(get_region,), daemon=True, name="capture"),
        threading.Thread(target=inference_thread, args=(model,), daemon=True, name="inference"),
        threading.Thread(target=control_thread, args=(target_window, calib, session_data), daemon=True, name="control"),
        threading.Thread(target=mouse_move_thread, daemon=True, name="mouse"),
        threading.Thread(target=spam_e_key, daemon=True, name="spam_e"),
        threading.Thread(target=spam_space_key, daemon=True, name="spam_space"),
        threading.Thread(target=telemetry_worker_thread, daemon=True, name="telemetry"),
    ]

    # Thread de OCR — inicializada em segundo plano para não bloquear o arranque
    threads.append(
        threading.Thread(
            target=ocr_thread,
            args=(ocr_cfg, is_dev, session_data),
            daemon=True,
            name="ocr",
        )
    )

    # Heartbeat de segurança em produção
    if not is_dev and (session_data.get("license_key") or session_data.get("access_token")):
        threads.append(
            threading.Thread(
                target=heartbeat_thread,
                args=(
                    session_data.get("license_key", ""),
                    session_data.get("api_url", ""),
                    session_data.get("server_id", ""),
                    session_data.get("access_token", ""),
                    session_data.get("hwid", ""),
                ),
                daemon=True,
                name="heartbeat",
            )
        )

    for t in threads:
        t.start()

    emit_event("BOT_START", {
        "server_id": session_data.get("server_id", ""),
        "window": window_title,
        "target_hwnd": target_window,
    })

    log.info("[SUCESSO] Agente ativo e a monitorizar.")
    print("[READY] Agente ativo e a monitorizar.", flush=True)
    print("[SUCESSO] Agente ativo e a monitorizar", flush=True)
    notify_sound("start")

    _global_stop_reason = "SHUTDOWN"
    goal_type = user_settings.get("goalType", "complete")
    goal_time_str = user_settings.get("goalTime") or user_settings.get("goal_time") or "02:00"
    target_dt = compute_target_datetime(goal_time_str) if goal_type == "time" else None
    goal_action = user_settings.get("goalAction") or user_settings.get("goal_action") or "f8_quit"
    if goal_action in ("close_game", "suspend_pc"):
        goal_action = "f8_quit"
    notify_discord = bool(user_settings.get("notifyDiscord", True))
    main_session_start = time.perf_counter()

    try:
        user32 = ctypes.windll.user32
        while not shutdown_event.is_set():
            # A tecla de paragem não deve ser processada se os inputs foram interrompidos ou se a meta foi alcançada
            if stop_inputs_event.is_set() or _global_stop_reason.startswith("GOAL_"):
                time.sleep(0.05)
                continue

            # Fallback de segurança para meta de horário caso o watchdog da thread de OCR não tenha disparado
            if goal_type == "time" and target_dt is not None and datetime.now() >= target_dt:
                log.info("[GOAL] Horário limite atingido no watchdog da thread principal (%s).", goal_time_str)
                _global_stop_reason = f"GOAL_Horário programado atingido ({goal_time_str})"
                _goal_action_to_run = goal_action
                stop_inputs_event.set()
                bot_active.clear()
                is_sprinting.clear()
                release_all_keys()

                if not _session_concluded.is_set():
                    screenshot_b64 = None
                    last_f = shared_ocr_state.get("latest_frame")
                    if notify_discord and last_f is not None:
                        try:
                            ok, buf = cv2.imencode(".jpg", last_f, [cv2.IMWRITE_JPEG_QUALITY, 85])
                            if ok:
                                screenshot_b64 = base64.b64encode(buf).decode("utf-8")
                        except Exception as e:
                            log.error("[GOAL_ERROR] Falha ao codificar printscreen: %s", e)
                    init_a = shared_ocr_state.get("initial_actions")
                    last_a = shared_ocr_state.get("last_actions")
                    done_a = (init_a - last_a) if (init_a is not None and last_a is not None and init_a >= last_a) else 0
                    rem_a = last_a if last_a is not None else 0
                    send_session_conclusion(
                        session_data=session_data,
                        screenshot_b64=screenshot_b64,
                        actions_done=done_a,
                        remaining=rem_a,
                        duration_seconds=int(time.perf_counter() - main_session_start),
                        goal_action=goal_action,
                        notify_discord=notify_discord,
                    )

                notify_sound("goal")
                shutdown_event.set()
                break

            # A tecla de paragem configurada (ex: Q) NÃO deve funcionar quando o bot está pausado (Alt-Tab)
            # ou quando a janela do FiveM não é a janela em foco ativo no Windows.
            if not is_focus_paused.is_set():
                is_foreground_game = True
                if target_window > 0:
                    try:
                        is_foreground_game = (user32.GetForegroundWindow() == target_window)
                    except Exception:
                        is_foreground_game = True

                if is_foreground_game and bool(user32.GetAsyncKeyState(vk_stop) & 0x8000):
                    notify_sound("stop")
                    print(f"[STATUS] STOPPED_BY_USER_KEY: {stop_key_name}", flush=True)
                    log.info("[INFO] Tecla %s premida no jogo - a encerrar bot...", stop_key_name)
                    _global_stop_reason = f"USER_KEY_{stop_key_name}"
                    _goal_action_to_run = None
                    stop_inputs_event.set()
                    bot_active.clear()
                    is_sprinting.clear()
                    release_all_keys()
                    shutdown_event.set()
                    break
            time.sleep(0.05)
    except KeyboardInterrupt:
        _global_stop_reason = "KEYBOARD_INTERRUPT"
        _goal_action_to_run = None
        stop_inputs_event.set()
        bot_active.clear()
        is_sprinting.clear()
        release_all_keys()
        shutdown_event.set()
    finally:
        try:
            # 1. Paragem imediata e incondicional de inputs e libertação de teclas
            stop_inputs_event.set()
            shutdown_event.set()
            bot_active.clear()
            is_sprinting.clear()
            release_all_keys()

            if not _global_stop_reason.startswith("USER_KEY_") and not _global_stop_reason.startswith("GOAL_"):
                notify_sound("stop")
            _is_clean_shutdown = True

            # 2. Junção rápida das threads ativas para drenagem limpa (evita crash do interpretador)
            for t in threads:
                if t.is_alive() and t is not threading.current_thread():
                    try:
                        t.join(timeout=0.15)
                    except Exception:
                        pass

            # 3. Telemetria de encerramento
            actions_done = 0
            init_act = shared_ocr_state.get("initial_actions")
            last_act = shared_ocr_state.get("last_actions")
            if init_act is not None and last_act is not None and init_act >= last_act:
                actions_done = max(0, int(init_act - last_act))
            emit_event_sync("BOT_STOP", {"reason": _global_stop_reason, "actions_done": actions_done}, timeout=1.5)
            log.info("[INFO] Agente terminado e todas as teclas libertadas.")
            print("[STATUS] STOPPED_CLEANLY", flush=True)

            # Execução segura da ação de saída configurada (na thread principal, imune a interferências de teclas)
            if _goal_action_to_run:
                try:
                    execute_system_exit_action(_goal_action_to_run)
                except Exception as e:
                    log.error("[GOAL_ERROR] Falha ao executar ação de encerramento '%s': %s", _goal_action_to_run, e)
        except Exception as e:
            log.error("[FATAL_SHUTDOWN_ERROR] Erro no encerramento: %s", e)
        finally:
            reset_high_res_timer()
            if sys.stdout:
                try:
                    sys.stdout.flush()
                except Exception:
                    pass
            if sys.stderr:
                try:
                    sys.stderr.flush()
                except Exception:
                    pass
            # os._exit(0) invoca ExitProcess(0) do Windows imediatamente sem desmontagem destrutiva de DLLs nativas
            os._exit(0)


if __name__ == "__main__":
    import multiprocessing
    multiprocessing.freeze_support()
    main()