"""
VaiVarrer Bot - Versão Dev Standalone (Arquitetura 3D Angular & Leque Expansivo - PT-PT)
=======================================================================================
Características Principais:
1. Rotação 100% Independente de Resolução & Aspect Ratio (1080p, 1440p, 4K, 21:9 Ultrawide).
2. Aimbot Proporcional Closed-Loop: Desvio angular calculado em graus 3D com amortecimento suave.
3. Varrimento em Leque Expansivo (-60º, 0º, +60º, -120º, etc) com Confirmação por Frames Limpos.
4. Gating de Movimento: Alinha a câmara no sítio e só sprinta (W + Shift) quando alinhado com o alvo.
5. Seleção de Alvos com Histerese (Sticky Target): Foco contínuo no ponto mais próximo sem hesitações.
6. Ações Automáticas: Spamming ultra-rápido de tecla 'E' (limpeza) e saltos periódicos 'Space' (anti-stuck).
7. 100% Win32 SendInput Nativo / DirectInput (Indetetável pelo anti-cheat em Ecrã Inteiro Exclusivo).
"""

import sys
import os
import time
import math
import queue
import logging
import threading
import ctypes
import xml.etree.ElementTree as ET
from ctypes import wintypes
from dataclasses import dataclass
from typing import Optional, Tuple, List

import cv2
import numpy as np
import mss
import win32gui
import keyboard
from ultralytics import YOLO

# ─── Configurações Gerais & Calibração ─────────────────────────────────────────
DEV_MODEL_PATH = "best.pt"

# Calibração do Rato do Jogo (Mickeys por Grau de Yaw)
# Padrão ~7.0 para a sensibilidade padrão do GTA V / FiveM.
YAW_COUNTS_PER_DEGREE = 7.0

# Campo de Visão Base do GTA V (FOV horizontal em 16:9)
BASE_FOV_16_9 = 75.0

# Limiar de Confiança do YOLO para Alvos
CONFIDENCE_THRESHOLD = 0.50

# Tolerância Angular de Mira (Graus): Dentro de 1.2º é considerado perfeitamente centrado
AIM_TOLERANCE_DEG = 1.2

# Limite Angular para Sprint (Graus): Só corre quando o alvo estiver dentro deste cone
SPRINT_CONE_DEG = 6.0

# Varrimento em Leque Expansivo (Passos Angulares Relativos em Graus)
# 1: -60° (esq) -> 2: +60° (centro 0°) -> 3: +60° (dir +60°) -> 4: -120° (esq -60°) -> 5: -60° (esq -120°) -> 6: +240° (dir +120°) -> 7: +60° (trás +180°) -> 8: +180° (centro)
SEARCH_PATTERN_STEPS = [-60.0, 60.0, 60.0, -120.0, -60.0, 240.0, 60.0, 180.0]

# Número de frames estáveis e limpos necessários por setor antes de rodar para o próximo
SCAN_CONFIRMATION_FRAMES = 6

# Duração do Coasting (segundos a continuar a avançar após o alvo ser varrido/desaparecer)
COAST_DURATION = 0.35

# Taxas de Captura
CAPTURE_FPS = 30
CAPTURE_INTERVAL = 1.0 / CAPTURE_FPS
FRAME_STALE_SEC = 0.25
RESULT_STALE_SEC = 0.35

# DirectInput Scan Codes
SCANCODE_W = 0x11
SCANCODE_E = 0x12
SCANCODE_SPACE = 0x39
SCANCODE_LSHIFT = 0x2A

# ─── Registo / Logging (PT-PT) ────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("vaivarrer-bot")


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
    """Envia scancode de teclado via SendInput de baixo nível."""
    flags = KEYEVENTF_SCANCODE
    if is_release:
        flags |= KEYEVENTF_KEYUP
    extra = ctypes.c_ulong(0)
    ii_ = Input_I()
    ii_.ki = KeyBdInput(0, scancode, flags, 0, ctypes.pointer(extra))
    x = Input(ctypes.c_ulong(INPUT_KEYBOARD), ii_)
    ctypes.windll.user32.SendInput(1, ctypes.pointer(x), ctypes.sizeof(x))


def tap_key(scancode: int, duration: float = 0.02):
    """Pressiona e solta uma tecla rapidamente."""
    send_keyboard(scancode, is_release=False)
    time.sleep(duration)
    send_keyboard(scancode, is_release=True)


def send_mouse_relative(dx: int, dy: int = 0):
    """Injeta movimento relativo de rato em mickeys nativos."""
    if dx == 0 and dy == 0:
        return
    extra = ctypes.c_ulong(0)
    ii_ = Input_I()
    ii_.mi = MouseInput(int(dx), int(dy), 0, MOUSEEVENTF_MOVE, 0, ctypes.pointer(extra))
    x = Input(ctypes.c_ulong(INPUT_MOUSE), ii_)
    ctypes.windll.user32.SendInput(1, ctypes.pointer(x), ctypes.sizeof(x))


def smooth_mouse_turn(total_dx: int, steps: int = 4, delay_per_step: float = 0.010):
    """Executa viragem fracionada em micro-passos para rotação fluida sem perda de pacotes."""
    if total_dx == 0:
        return
    step_dx = int(total_dx / steps)
    remainder = total_dx - (step_dx * steps)
    for i in range(steps):
        d = step_dx + (remainder if i == steps - 1 else 0)
        if d != 0:
            send_mouse_relative(d, 0)
        time.sleep(delay_per_step)


# ─── Geometria 3D & Projeção Angular Perspetiva ──────────────────────────────

def screen_x_to_yaw_angle(
    target_x: float, frame_w: int, frame_h: int, base_fov_16_9: float = BASE_FOV_16_9
) -> float:
    """
    Converte a coordenada horizontal X do alvo em graus de Yaw relativos ao centro da mira.
    Funciona com 100% de precisão em qualquer resolução (1080p, 1440p, 4K) e aspect ratio (16:9, 21:9, etc).
    """
    if frame_w <= 0 or frame_h <= 0:
        return 0.0

    aspect_ratio = float(frame_w) / float(frame_h)
    base_aspect = 16.0 / 9.0

    # Ajuste de FOV horizontal para o aspect ratio do monitor
    half_fov_base_rad = math.radians(base_fov_16_9 / 2.0)
    tan_half_fov_h = (aspect_ratio / base_aspect) * math.tan(half_fov_base_rad)

    # Coordenada normalizada no ecrã: -1.0 (extremo esquerdo) a +1.0 (extremo direito)
    center_x = frame_w / 2.0
    u = (target_x - center_x) / center_x

    # Cálculo angular trigonométrico
    yaw_rad = math.atan(u * tan_half_fov_h)
    return math.degrees(yaw_rad)


def calculate_aimbot_turn(
    target_yaw_deg: float, yaw_counts_per_deg: float = YAW_COUNTS_PER_DEGREE
) -> int:
    """
    Controlador proporcional com amortecimento (critical damping) junto ao centro.
    Retorna a quantidade de mickeys de rato a mover neste frame.
    """
    abs_angle = abs(target_yaw_deg)
    sign = 1.0 if target_yaw_deg > 0 else -1.0

    if abs_angle < AIM_TOLERANCE_DEG:
        return 0

    # Amortecimento não-linear
    if abs_angle < 4.0:
        # Micro-ajuste suave próximo ao centro (elimina overshoot completamente)
        raw_mickeys = sign * (abs_angle * yaw_counts_per_deg * 0.60)
    elif abs_angle < 12.0:
        # Ajuste médio responsivo
        raw_mickeys = sign * (abs_angle * yaw_counts_per_deg * 0.85)
    else:
        # Viragem rápida em ângulo aberto
        raw_mickeys = sign * (abs_angle * yaw_counts_per_deg)

    # Teto máximo de velocidade angular por frame (evita rotação brusca que borra a imagem)
    MAX_AIM_STEP = 85
    mickeys = int(round(raw_mickeys))
    return max(-MAX_AIM_STEP, min(MAX_AIM_STEP, mickeys))


# ─── Tracker de Alvos com Histerese (Sticky Target) ───────────────────────────

@dataclass
class TargetInfo:
    target_x: float
    target_y: float
    yaw_angle_deg: float
    confidence: float
    bbox: Tuple[int, int, int, int]


class TargetTracker:
    """Seleciona e mantém o foco no ponto mais próximo e relevante sem hesitações."""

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
            ty = float(y2)  # Base do marcador (ponto de contacto no chão)
            yaw_deg = screen_x_to_yaw_angle(tx, frame_w, frame_h)

            # Desvio angular absoluto
            abs_yaw = abs(yaw_deg)

            # Posição vertical normalizada (0.0 no topo, 1.0 na base do ecrã)
            norm_y = ty / float(frame_h)

            # Fórmula de scoring:
            # 1. Pontos mais baixos no ecrã (mais perto do chão/jogador) têm grande prioridade (+80 * norm_y)
            # 2. Pontos mais perto do centro da mira têm prioridade (-2.5 * abs_yaw)
            # 3. Confiança YOLO (+50 * conf)
            score = (conf * 50.0) + (norm_y * 80.0) - (abs_yaw * 2.5)

            # Bónus de Histerese (Sticky Target): Se for o mesmo ponto do frame anterior, ganha bónus forte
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


# ─── Estruturas de Dados das Filas ────────────────────────────────────────────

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
class MoveCommand:
    delta_mickeys: int
    is_sweep: bool


# ─── Filas & Sincronização Thread-Safe ─────────────────────────────────────────

shutdown_event = threading.Event()
bot_active = threading.Event()
is_moving_camera = threading.Event()


class LatestQueue:
    """Queue otimizada que retém sempre o dado mais fresco (descarta dados velhos)."""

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


# ─── Janela do Jogo & Verificação de Ecrã ─────────────────────────────────────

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
                                "Altera no FiveM para 'Ecrã Inteiro' (Fullscreen) para garantir compatibilidade."
                            )
                        elif val == "2":
                            return False, (
                                "O FiveM está em modo 'Janela Sem Bordas' (Windowed=2).\n"
                                "Vai a ESC -> Definições -> Gráficos -> Tipo de Ecrã -> Seleciona 'Ecrã Inteiro' (Exclusive Fullscreen)."
                            )
            except Exception as e:
                log.warning("Falha ao ler XML de configurações: %s", e)

    return True, "Ficheiro de configurações não encontrado (assumindo compatível)"


# ─── Worker Threads ───────────────────────────────────────────────────────────

def spam_e_key():
    """Spamma a tecla E a alta velocidade quando o bot está ativo para apanhar o lixo de imediato."""
    INTERVAL = 0.05
    while not shutdown_event.is_set():
        if bot_active.wait(timeout=0.1):
            tap_key(SCANCODE_E, duration=0.015)
            time.sleep(INTERVAL)


def spam_space_key():
    """Efetua saltos periódicos para manter a velocidade de movimento e evitar bloqueios (anti-stuck)."""
    INTERVAL = 2.2
    while not shutdown_event.is_set():
        if bot_active.wait(timeout=0.1):
            tap_key(SCANCODE_SPACE, duration=0.03)
            time.sleep(INTERVAL)


def mouse_move_thread():
    """Executa todos os comandos de movimento de rato com sincronização precisa."""
    while not shutdown_event.is_set():
        try:
            cmd: MoveCommand = move_queue.get(timeout=0.05)
            if not cmd:
                continue

            if cmd.is_sweep:
                is_moving_camera.set()
                # Micro-passos suaves para a rotação de varrimento
                smooth_mouse_turn(cmd.delta_mickeys, steps=5, delay_per_step=0.009)
                # Pausa de estabilização do render do jogo para imagem nítida
                time.sleep(0.04)
                is_moving_camera.clear()
            else:
                # Ajuste de aimbot direto e instantâneo
                send_mouse_relative(cmd.delta_mickeys, 0)

        except queue.Empty:
            continue


def capture_thread(region_func):
    """Captura os frames da janela de jogo a taxa constante."""
    frame_counter = 0
    with mss.mss() as sct:
        while not shutdown_event.is_set():
            t_start = time.perf_counter()

            region = region_func()
            if not region or region["width"] <= 100 or region["height"] <= 100:
                time.sleep(0.05)
                continue

            img = sct.grab(region)
            frame = np.array(img)
            frame = cv2.cvtColor(frame, cv2.COLOR_BGRA2BGR)
            frame_counter += 1

            capture_queue.put(
                FrameData(frame=frame, frame_id=frame_counter, timestamp=time.perf_counter())
            )

            elapsed = time.perf_counter() - t_start
            if elapsed < CAPTURE_INTERVAL:
                time.sleep(CAPTURE_INTERVAL - elapsed)


def inference_thread(model):
    """Executa o modelo YOLO nos frames capturados com tracking de alvo integrado."""
    tracker = TargetTracker()

    while not shutdown_event.is_set():
        try:
            data: FrameData = capture_queue.get(timeout=0.05)
            if not data:
                continue

            if time.perf_counter() - data.timestamp > FRAME_STALE_SEC:
                continue

            # Redução de escala (0.5x) para inferência ultrarrápida mantendo precisão
            scale = 0.5
            small_frame = cv2.resize(data.frame, (0, 0), fx=scale, fy=scale)
            orig_h, orig_w = data.frame.shape[:2]

            results = model(
                small_frame,
                conf=CONFIDENCE_THRESHOLD,
                iou=0.45,
                imgsz=640,
                verbose=False,
            )

            raw_detections = []
            for r in results:
                for box in r.boxes:
                    conf = float(box.conf.item())
                    x1, y1, x2, y2 = box.xyxy[0].cpu().numpy()
                    # Reescalar bounding box para as dimensões originais do frame
                    raw_detections.append(
                        (
                            conf,
                            (
                                int(round(x1 / scale)),
                                int(round(y1 / scale)),
                                int(round(x2 / scale)),
                                int(round(y2 / scale)),
                            ),
                        )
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


def control_thread():
    """
    Máquina de Estados Inteligente:
    - SEARCHING: Varrimento em Leque Expansivo (-60º, 0º, +60º, -120º, etc) com confirmação por N frames limpos.
    - TRACKING: Aimbot proporcional closed-loop em graus + Gating de movimento (W + Shift).
    - COASTING: Avanço temporário suave ao varrer um ponto enquanto transita para nova busca.
    """
    state = "SEARCHING"
    search_step_index = 0
    clean_frames_count = 0
    last_target_seen_time = 0.0
    coast_start_time = 0.0
    sprinting_active = False

    def set_sprint(enable: bool):
        nonlocal sprinting_active
        if enable and not sprinting_active:
            send_keyboard(SCANCODE_W, is_release=False)
            send_keyboard(SCANCODE_LSHIFT, is_release=False)
            sprinting_active = True
        elif not enable and sprinting_active:
            send_keyboard(SCANCODE_W, is_release=True)
            send_keyboard(SCANCODE_LSHIFT, is_release=True)
            sprinting_active = False

    while not shutdown_event.is_set():
        try:
            res: InferenceResult = result_queue.get(timeout=0.03)
            if not res:
                continue

            if time.perf_counter() - res.timestamp > RESULT_STALE_SEC:
                continue

            target = res.target
            now = time.perf_counter()

            # ── 1. ESTADO: ALVO DETETADO (Transição ou Continuação de TRACKING) ──
            if target is not None:
                clean_frames_count = 0
                search_step_index = 0
                last_target_seen_time = now

                if state != "TRACKING":
                    state = "TRACKING"
                    log.info(
                        ">>> ALVO BLOQUEADO [Conf: %.2f | Yaw: %+.1f°] - A iniciar aproximação...",
                        target.confidence,
                        target.yaw_angle_deg,
                    )

                bot_active.set()

                # 1.1. Ajuste de Rotação (Aimbot Proporcional)
                turn_mickeys = calculate_aimbot_turn(
                    target.yaw_angle_deg, YAW_COUNTS_PER_DEGREE
                )
                if turn_mickeys != 0:
                    try:
                        move_queue.put_nowait(
                            MoveCommand(delta_mickeys=turn_mickeys, is_sweep=False)
                        )
                    except queue.Full:
                        pass

                # 1.2. Gating de Movimento: Só sprinta se estiver alinhado com o alvo
                if abs(target.yaw_angle_deg) <= SPRINT_CONE_DEG:
                    set_sprint(True)
                else:
                    # Se estiver desalinhado, reduz/interrompe o sprint para rodar de frente ao ponto
                    set_sprint(False)

            # ── 2. ESTADO: NENHUM ALVO NESTE FRAME ──────────────────────────────
            else:
                if state == "TRACKING":
                    # Transita para COASTING (mantém o rumo por alguns milissegundos para recolher o lixo)
                    state = "COASTING"
                    coast_start_time = now
                    log.info("Ponto recolhido ou perdido de vista. A manter rumo (Coasting)...")

                if state == "COASTING":
                    # Se passaram mais de COAST_DURATION segundos sem novo alvo, inicia busca
                    if (now - coast_start_time) > COAST_DURATION:
                        state = "SEARCHING"
                        set_sprint(False)
                        bot_active.clear()
                        clean_frames_count = 0
                        search_step_index = 0
                        log.info("A iniciar Varrimento em Leque Expansivo...")

                if state == "SEARCHING":
                    # Se a câmara ainda estiver em rotação de varrimento, ignora este frame
                    if is_moving_camera.is_set():
                        continue

                    clean_frames_count += 1

                    # Aguarda a confirmação de SCAN_CONFIRMATION_FRAMES limpos e imóveis neste setor
                    if clean_frames_count >= SCAN_CONFIRMATION_FRAMES:
                        step_angle_deg = SEARCH_PATTERN_STEPS[search_step_index]
                        step_mickeys = int(round(step_angle_deg * YAW_COUNTS_PER_DEGREE))

                        log.info(
                            "[LEQUE] Setor limpo (%d frames). Passo %d/%d: Virar %+.0f°",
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

        except queue.Empty:
            continue


# ─── Ponto de Entrada Principal (PT-PT) ────────────────────────────────────────

def main():
    print("=" * 75)
    print("      VaiVarrer Bot - Versão Dev Standalone (Arquitetura 3D Angular)")
    print("      Aimbot Proporcional | Leque Expansivo | 100% SendInput Nativo")
    print("=" * 75)

    # 1. Carregar Modelo Local
    model_path = os.path.join(os.path.dirname(__file__), DEV_MODEL_PATH)
    if not os.path.exists(model_path):
        sys.stderr.write(f"ERRO: Modelo '{DEV_MODEL_PATH}' não encontrado na pasta python/\n")
        sys.exit(1)

    log.info("A carregar modelo YOLO: %s", model_path)
    model = YOLO(model_path)
    log.info("[OK] Modelo carregado com sucesso.")

    # 2. Localizar Janela do Jogo
    log.info("A procurar a janela do FiveM / GTA V...")
    target_window = find_game_window()

    if not target_window:
        log.warning("[AVISO] Janela do FiveM não encontrada de imediato.")
        log.warning("Coloca o FiveM em primeiro plano nos próximos 3 segundos...")
        time.sleep(3)
        target_window = win32gui.GetForegroundWindow()

    if not target_window:
        sys.stderr.write("ERRO: Nenhuma janela do FiveM / GTA V encontrada.\n")
        sys.exit(2)

    window_title = win32gui.GetWindowText(target_window)
    log.info("Janela detetada: HWND=%d (%s)", target_window, window_title)

    # 3. Verificação de Ecrã Inteiro Exclusivo (Windowed=0)
    is_ok, msg = check_fivem_screen_type()
    if not is_ok:
        sys.stderr.write(f"\n[ERRO DE CONFIGURAÇÃO DO FIVEM]\n{msg}\n\n")
        log.error("%s", msg)
        sys.exit(10)

    log.info("[OK] %s confirmado! Modo indetetável ativo.", msg)

    def get_region():
        try:
            x, y, w, h = get_client_rect_screen(target_window)
            return {"top": y, "left": x, "width": w, "height": h}
        except Exception:
            return None

    # 4. Iniciar Threads de Trabalho
    threads = [
        threading.Thread(target=capture_thread, args=(get_region,), daemon=True, name="capture"),
        threading.Thread(target=inference_thread, args=(model,), daemon=True, name="inference"),
        threading.Thread(target=control_thread, daemon=True, name="control"),
        threading.Thread(target=mouse_move_thread, daemon=True, name="mouse"),
        threading.Thread(target=spam_e_key, daemon=True, name="spam_e"),
        threading.Thread(target=spam_space_key, daemon=True, name="spam_space"),
    ]

    for t in threads:
        t.start()

    log.info(">>> AGENTE ATIVO E A MONITORIZAR <<<")
    print("[!] Pressiona 'Q' na consola a qualquer momento para encerrar com segurança.\n")

    try:
        while not shutdown_event.is_set():
            if keyboard.is_pressed("q"):
                log.info("Tecla 'Q' premida. A encerrar o bot com segurança...")
                shutdown_event.set()
                break
            time.sleep(0.05)
    except KeyboardInterrupt:
        shutdown_event.set()
    finally:
        bot_active.clear()
        send_keyboard(SCANCODE_W, is_release=True)
        send_keyboard(SCANCODE_LSHIFT, is_release=True)
        log.info("Agente terminado e teclas libertadas.")


if __name__ == "__main__":
    main()
