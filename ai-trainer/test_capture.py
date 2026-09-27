#!/usr/bin/env python3
"""
VaiVarrer Vision Debugger - Captura fullscreen e inferencia YOLO em tempo real.
Disparado globalmente pela tecla '6' (teclado normal ou numpad).
"""

import argparse
import datetime
import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import mss
import numpy as np
import torch
import win32api
import win32con

try:
    import winsound
except ImportError:
    winsound = None

from ultralytics import YOLO

DEFAULT_MODEL_CANDIDATES = [
    Path("C:/PROGRAMATION/robo-front/ai-trainer/todas as AI's/novas atua/atlantic/v6/best.pt"),
    Path("C:/PROGRAMATION/robo-front/ai-trainer/todas as AI's/latest/best.pt"),
    Path("C:/PROGRAMATION/robo-front/ai-trainer/todas as AI's/novas atua/fearless/v2/best.pt"),
    Path("C:/PROGRAMATION/robo-front/runs/detect/train/weights/best.pt"),
    Path("C:/PROGRAMATION/robo-front/ai-trainer/best.onnx"),
    Path("C:/PROGRAMATION/robo-front/best.onnx"),
]


class VisionDebugger:
    def __init__(
        self,
        model_path: Optional[str] = None,
        conf_threshold: float = 0.65,
        min_conf: float = 0.20,
        output_dir: str = "captures",
        sound: bool = True,
        monitor_idx: int = 1,
        device: Optional[str] = None,
    ):
        self.conf_threshold = conf_threshold
        self.min_conf = min_conf
        self.sound = sound
        self.monitor_idx = monitor_idx

        # Seleciona automaticamente GPU se disponivel
        if device is None:
            self.device = "cuda:0" if torch.cuda.is_available() else "cpu"
        else:
            self.device = device

        self.base_dir = Path(output_dir).resolve()
        self.raw_dir = self.base_dir / "raw"
        self.annotated_dir = self.base_dir / "annotated"
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        self.annotated_dir.mkdir(parents=True, exist_ok=True)
        self.log_file = self.base_dir / "captures_log.jsonl"

        self.temp_dir: Optional[tempfile.TemporaryDirectory] = None
        self.model = self._load_yolo_model(model_path)
        self.sct = mss.mss()

        num_monitors = len(self.sct.monitors)
        if self.monitor_idx >= num_monitors:
            print(f"[AVISO] Monitor {self.monitor_idx} nao encontrado. A usar monitor 1.")
            self.monitor_idx = 1
        self.monitor_spec = self.sct.monitors[self.monitor_idx]

        # Warmup inicial na GPU para eliminar latencia no primeiro clique
        self._warmup()

    def _load_yolo_model(self, model_path: Optional[str]) -> YOLO:
        target_path: Optional[Path] = None

        if model_path:
            p = Path(model_path).resolve()
            if not p.exists():
                raise FileNotFoundError(f"Modelo especificado nao encontrado: {p}")
            target_path = p
        else:
            for candidate in DEFAULT_MODEL_CANDIDATES:
                if candidate.exists():
                    target_path = candidate
                    break

        if not target_path or not target_path.exists():
            raise FileNotFoundError(
                "Nenhum modelo YOLO (.pt ou .onnx) encontrado nos caminhos padrao."
            )

        print(f"[MODELO] A carregar: {target_path}")

        # PyTorch/Ultralytics tem um bug conhecido ao ler caminhos com apostrofo
        safe_path = target_path
        if "'" in str(target_path):
            self.temp_dir = tempfile.TemporaryDirectory()
            safe_copy = Path(self.temp_dir.name) / target_path.name
            shutil.copy2(target_path, safe_copy)
            safe_path = safe_copy

        model = YOLO(str(safe_path))
        if self.device.startswith("cuda"):
            model.to(self.device)

        dev_name = (
            torch.cuda.get_device_name(0)
            if self.device.startswith("cuda") and torch.cuda.is_available()
            else "CPU"
        )
        print(f"[MODELO] Ativo em: {self.device} ({dev_name})")
        print(f"[MODELO] Classes: {model.names}")
        print(
            f"[CONFIG] Threshold de decisao: {self.conf_threshold:.2f} "
            f"(Deteções < {self.conf_threshold:.2f} marcadas a laranja como filtradas)"
        )
        return model

    def _warmup(self) -> None:
        dummy = np.zeros((640, 640, 3), dtype=np.uint8)
        self.model.predict(
            source=dummy,
            conf=self.min_conf,
            verbose=False,
            imgsz=640,
            device=self.device,
        )

    def close(self):
        if hasattr(self, "sct") and self.sct:
            self.sct.close()
        if self.temp_dir:
            self.temp_dir.cleanup()

    def capture_fullscreen(self) -> np.ndarray:
        img = self.sct.grab(self.monitor_spec)
        raw_view = np.frombuffer(img.raw, dtype=np.uint8).reshape((img.height, img.width, 4))
        return cv2.cvtColor(raw_view, cv2.COLOR_BGRA2BGR)

    def play_feedback_sound(self, has_accepted: bool, has_filtered: bool):
        if not self.sound or not winsound:
            return
        try:
            if has_accepted:
                # Dois beeps ascendentes para alvo aceite
                winsound.Beep(1200, 70)
                winsound.Beep(1800, 100)
            elif has_filtered:
                # Beep medio para detecao abaixo do threshold
                winsound.Beep(900, 110)
            else:
                # Tom curto mais baixo para ecrã limpo
                winsound.Beep(550, 70)
        except Exception:
            pass

    def process_frame(
        self, frame: np.ndarray, capture_id: Optional[str] = None
    ) -> Tuple[np.ndarray, List[Dict[str, Any]], float]:
        if capture_id is None:
            capture_id = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")

        t0 = time.perf_counter()
        results = self.model.predict(
            source=frame,
            conf=self.min_conf,
            verbose=False,
            imgsz=640,
            device=self.device,
        )[0]
        inference_ms = (time.perf_counter() - t0) * 1000.0

        detections: List[Dict[str, Any]] = []
        annotated_frame = frame.copy()

        for box in results.boxes:
            cls_id = int(box.cls[0].item())
            conf = float(box.conf[0].item())
            coords = box.xyxy[0].tolist()
            x1, y1, x2, y2 = [int(round(c)) for c in coords]
            cls_name = self.model.names.get(cls_id, str(cls_id))

            is_accepted = conf >= self.conf_threshold
            detections.append(
                {
                    "class_id": cls_id,
                    "class_name": cls_name,
                    "confidence": round(conf, 4),
                    "box": [x1, y1, x2, y2],
                    "accepted": is_accepted,
                }
            )

        detections.sort(key=lambda d: d["confidence"], reverse=True)
        self._draw_annotations(annotated_frame, detections, inference_ms)

        return annotated_frame, detections, inference_ms

    def _draw_annotations(
        self,
        img: np.ndarray,
        detections: List[Dict[str, Any]],
        inference_ms: float,
    ):
        h, w = img.shape[:2]

        # Cabecalho translucido com metricas
        header_h = 56
        overlay = img.copy()
        cv2.rectangle(overlay, (0, 0), (w, header_h), (20, 20, 24), -1)
        cv2.addWeighted(overlay, 0.85, img, 0.15, 0, img)
        cv2.line(img, (0, header_h), (w, header_h), (80, 80, 90), 1)

        accepted_count = sum(1 for d in detections if d["accepted"])
        filtered_count = len(detections) - accepted_count

        title_text = "VaiVarrer Vision Debugger | Tecla: [6]"
        cv2.putText(img, title_text, (20, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)

        stats_text = (
            f"Threshold: {self.conf_threshold:.2f} | "
            f"Alvos Aceites: {accepted_count} | "
            f"Filtrados: {filtered_count} | "
            f"Latencia: {inference_ms:.1f}ms ({self.device})"
        )
        cv2.putText(img, stats_text, (20, 47), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (200, 200, 200), 1)

        for det in detections:
            x1, y1, x2, y2 = det["box"]
            conf = det["confidence"]
            cls_name = det["class_name"]
            is_acc = det["accepted"]

            # Verde esmeralda para alvos aceites; laranja/ambar para filtrados
            if is_acc:
                box_color = (46, 204, 113)
                tag = f"[ALVO] {cls_name} {conf*100:.1f}%"
            else:
                box_color = (39, 130, 243)
                tag = f"[FILTRADO < {self.conf_threshold:.2f}] {conf*100:.1f}%"

            cv2.rectangle(img, (x1, y1), (x2, y2), box_color, 2)

            cx = (x1 + x2) // 2
            cy = (y1 + y2) // 2
            cv2.drawMarker(img, (cx, cy), box_color, cv2.MARKER_CROSS, 14, 2)

            font_scale = 0.52
            thickness = 1
            (tw, th), _ = cv2.getTextSize(tag, cv2.FONT_HERSHEY_SIMPLEX, font_scale, thickness)
            pill_y1 = max(0, y1 - th - 8)
            pill_y2 = y1
            pill_x1 = x1
            pill_x2 = min(w, x1 + tw + 10)

            cv2.rectangle(img, (pill_x1, pill_y1), (pill_x2, pill_y2), box_color, -1)
            cv2.putText(
                img,
                tag,
                (pill_x1 + 5, pill_y2 - 5),
                cv2.FONT_HERSHEY_SIMPLEX,
                font_scale,
                (0, 0, 0) if is_acc else (255, 255, 255),
                thickness,
                cv2.LINE_AA,
            )

    def save_capture(
        self,
        raw_frame: np.ndarray,
        annotated_frame: np.ndarray,
        detections: List[Dict[str, Any]],
        inference_ms: float,
    ) -> Tuple[Path, Path]:
        ts_str = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        raw_path = self.raw_dir / f"capture_{ts_str}.png"
        annotated_path = self.annotated_dir / f"capture_{ts_str}_annotated.png"

        cv2.imwrite(str(raw_path), raw_frame)
        cv2.imwrite(str(annotated_path), annotated_frame)

        log_entry = {
            "timestamp": datetime.datetime.now().isoformat(),
            "raw_image": str(raw_path.name),
            "annotated_image": str(annotated_path.name),
            "inference_ms": round(inference_ms, 2),
            "conf_threshold": self.conf_threshold,
            "device": self.device,
            "detections_count": len(detections),
            "accepted_count": sum(1 for d in detections if d["accepted"]),
            "detections": detections,
        }
        with open(self.log_file, "a", encoding="utf-8") as f:
            f.write(json.dumps(log_entry, ensure_ascii=False) + "\n")

        return raw_path, annotated_path

    def run_single_capture(self) -> None:
        raw = self.capture_fullscreen()
        annotated, detections, inf_ms = self.process_frame(raw)
        raw_p, ann_p = self.save_capture(raw, annotated, detections, inf_ms)

        has_acc = any(d["accepted"] for d in detections)
        has_filt = any(not d["accepted"] for d in detections)
        self.play_feedback_sound(has_acc, has_filt)

        print("\n" + "─" * 70)
        print(f"[📸 CAPTURA EFETUADA] {datetime.datetime.now().strftime('%H:%M:%S')}")
        print(f"  ├─ Latencia da IA: {inf_ms:.1f}ms")
        print(f"  ├─ Deteções encontradas: {len(detections)}")

        if detections:
            for idx, d in enumerate(detections, 1):
                status_tag = "ACEITE (Alvo)" if d["accepted"] else f"FILTRADO (< {self.conf_threshold:.2f})"
                print(
                    f"  │   #{idx}: {d['class_name']} | Conf: {d['confidence']*100:.1f}% "
                    f"-> [{status_tag}] | Box: {d['box']}"
                )
        else:
            print("  │   (Nenhum objeto detectado acima do min_conf)")

        print(f"  ├─ Imagem limpa (Raw):     {raw_p}")
        print(f"  └─ Imagem com boxes (IA):  {ann_p}")
        print("─" * 70)

    def listen_loop(self) -> None:
        print("\n" + "=" * 70)
        print("   VaiVarrer Vision Debugger - Modo de Escuta Ativo")
        print("=" * 70)
        print("  • Pressiona a tecla [6] no teclado ou numpad a qualquer momento ingame.")
        print(f"  • Threshold configurado: {self.conf_threshold:.2f}")
        print(f"  • Dispositivo acelerador: {self.device}")
        print(f"  • Guarda raw em:       {self.raw_dir}")
        print(f"  • Guarda anotado em:   {self.annotated_dir}")
        print("  • Para sair: fecha esta janela ou pressiona Ctrl+C no terminal.")
        print("=" * 70 + "\n")

        VK_KEY_6 = 0x36
        VK_NUMPAD6 = 0x66
        key_was_pressed = False

        try:
            while True:
                state_6 = win32api.GetAsyncKeyState(VK_KEY_6) & 0x8000
                state_num6 = win32api.GetAsyncKeyState(VK_NUMPAD6) & 0x8000
                is_pressed = bool(state_6 or state_num6)

                if is_pressed and not key_was_pressed:
                    key_was_pressed = True
                    self.run_single_capture()
                elif not is_pressed:
                    key_was_pressed = False

                time.sleep(0.015)
        except KeyboardInterrupt:
            print("\n[INFO] Sessao terminada pelo utilizador.")
        finally:
            self.close()


def main():
    parser = argparse.ArgumentParser(
        description="VaiVarrer Vision Debugger - Captura fullscreen com hotkey 6 e anotação YOLO."
    )
    parser.add_argument(
        "--model",
        type=str,
        default=None,
        help="Caminho para o ficheiro de modelo (.pt ou .onnx). Se omitido, deteta automaticamente.",
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.65,
        help="Threshold de confianca para aceitar alvos (padrao: 0.65).",
    )
    parser.add_argument(
        "--min-conf",
        type=float,
        default=0.20,
        help="Threshold mínimo para desenhar caixas de aviso (padrao: 0.20).",
    )
    parser.add_argument(
        "--output",
        type=str,
        default="captures",
        help="Pasta onde guardar as capturas (padrao: captures).",
    )
    parser.add_argument(
        "--device",
        type=str,
        default=None,
        help="Dispositivo de execucao (ex: 'cuda:0', 'cpu'). Padrao: auto-detecta GPU.",
    )
    parser.add_argument(
        "--no-sound",
        action="store_true",
        help="Desativa feedback sonoro ao capturar.",
    )
    parser.add_argument(
        "--monitor",
        type=int,
        default=1,
        help="Indice do monitor a capturar (1 = principal).",
    )
    parser.add_argument(
        "--test",
        action="store_true",
        help="Executa um teste imediato com imagem do dataset sem entrar em loop de escuta.",
    )

    args = parser.parse_args()

    debugger = VisionDebugger(
        model_path=args.model,
        conf_threshold=args.conf,
        min_conf=args.min_conf,
        output_dir=args.output,
        sound=not args.no_sound,
        monitor_idx=args.monitor,
        device=args.device,
    )

    if args.test:
        print("[TESTE] Modo de teste ativado. A procurar imagem de teste...")
        val_dir = Path("C:/PROGRAMATION/robo-front/ai-trainer/dataset/valid/images")
        sample_img = None
        if val_dir.exists():
            samples = list(val_dir.glob("*.jpg")) + list(val_dir.glob("*.png"))
            if samples:
                sample_img = samples[0]

        if sample_img:
            print(f"[TESTE] A testar com: {sample_img}")
            test_frame = cv2.imread(str(sample_img))
        else:
            print("[TESTE] A capturar ecrã atual para teste...")
            test_frame = debugger.capture_fullscreen()

        annotated, dets, inf_ms = debugger.process_frame(test_frame)
        raw_p, ann_p = debugger.save_capture(test_frame, annotated, dets, inf_ms)
        print(f"[OK] Teste concluido! Deteções: {len(dets)} ({inf_ms:.1f}ms)")
        print(f"     Raw:       {raw_p}")
        print(f"     Annotated: {ann_p}")
        debugger.close()
        return

    debugger.listen_loop()


if __name__ == "__main__":
    main()
