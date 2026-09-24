#!/usr/bin/env python3
"""
VaiVarrer AI Trainer - Exportador Ultrarrápido PyTorch (.pt) -> ONNX (.onnx)
===========================================================================
Exporta modelos treinados de deteção YOLOv8 para o formato ONNX simplificado e
otimizado para inferência ultra-rápida em RAM no cliente bot.
"""

import argparse
import os
import sys
import time
from pathlib import Path

try:
    from ultralytics import YOLO
except ImportError:
    print("[ERRO] ultralytics não está instalado. Execute: pip install ultralytics")
    sys.exit(1)


def find_default_weights(script_dir: Path) -> Path:
    candidates = [
        script_dir.parent / "runs" / "detect" / "train" / "weights" / "best.pt",
        script_dir / "runs" / "detect" / "train" / "weights" / "best.pt",
        script_dir / "todas as AI's" / "latest" / "best.pt",
        script_dir / "best.pt",
        script_dir.parent / "vaivarrer-desktop" / "python" / "best.pt",
    ]
    for c in candidates:
        if c.exists():
            return c

    # Procura recursiva por qualquer best.pt
    found = list(script_dir.glob("**/best.pt"))
    if found:
        return found[0]

    return candidates[0]


def export_model(
    weights_path: Path,
    output_path: Path = None,
    imgsz: int = 640,
    simplify: bool = True,
    half: bool = False,
) -> Path:
    if not weights_path.exists():
        raise FileNotFoundError(f"Ficheiro de pesos não encontrado: {weights_path}")

    pt_size_mb = weights_path.stat().st_size / (1024 * 1024)
    print(f"[INFO] A carregar modelo PyTorch: {weights_path} ({pt_size_mb:.2f} MB)")

    start_t = time.perf_counter()
    safe_weights = weights_path
    temp_dir = None
    if "'" in str(weights_path):
        import tempfile
        import shutil
        temp_dir = tempfile.TemporaryDirectory()
        safe_weights = Path(temp_dir.name) / "model_export.pt"
        shutil.copy2(weights_path, safe_weights)

    try:
        model = YOLO(str(safe_weights))

        print(f"[INFO] A exportar para formato ONNX (imgsz={imgsz}, simplify={simplify}, half={half})...")
        exported_file = model.export(
            format="onnx",
            imgsz=imgsz,
            simplify=simplify,
            half=half,
            dynamic=False,
        )
        elapsed = time.perf_counter() - start_t

        exported_path = Path(exported_file)
        if output_path and exported_path != output_path:
            output_path.parent.mkdir(parents=True, exist_ok=True)
            if output_path.exists():
                output_path.unlink()
            exported_path.rename(output_path)
            exported_path = output_path
        elif temp_dir and not output_path:
            # Se não especificou output_path e usou temp, salvar ao lado do weights original
            default_out = weights_path.parent / (weights_path.stem + ".onnx")
            if default_out.exists():
                default_out.unlink()
            exported_path.rename(default_out)
            exported_path = default_out
    finally:
        if temp_dir:
            temp_dir.cleanup()

    onnx_size_mb = exported_path.stat().st_size / (1024 * 1024)
    print(f"[OK] Exportação concluída em {elapsed:.2f}s!")
    print(f"[INFO] Tamanho PyTorch: {pt_size_mb:.2f} MB  ->  ONNX: {onnx_size_mb:.2f} MB")
    print(f"[INFO] Ficheiro gerado: {exported_path.resolve()}")

    # Verificação de integridade via onnxruntime
    try:
        import onnxruntime as ort

        print("[INFO] A verificar integridade do modelo com ONNX Runtime...")
        opts = ort.SessionOptions()
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        session = ort.InferenceSession(str(exported_path), sess_options=opts, providers=["CPUExecutionProvider"])
        inputs = session.get_inputs()
        outputs = session.get_outputs()
        print(f"   - Input name: {inputs[0].name}, shape: {inputs[0].shape}, type: {inputs[0].type}")
        print(f"   - Output name: {outputs[0].name}, shape: {outputs[0].shape}, type: {outputs[0].type}")
        print("[OK] Verificação ONNX Runtime com sucesso! Modelo pronto para produção.")
    except ImportError:
        print("[AVISO] onnxruntime não está instalado neste ambiente para testar integridade (opcional).")
    except Exception as e:
        print(f"[AVISO] Aviso ao testar integridade com ONNX Runtime: {e}")

    return exported_path


def main():
    script_dir = Path(__file__).parent.resolve()
    default_weights = find_default_weights(script_dir)

    parser = argparse.ArgumentParser(
        description="Exportar pesos YOLO (.pt) para ONNX simplificado para VaiVarrer."
    )
    parser.add_argument(
        "-w",
        "--weights",
        type=str,
        default=str(default_weights),
        help=f"Caminho para o ficheiro .pt (padrão: {default_weights})",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=str,
        default=None,
        help="Caminho do ficheiro .onnx de saída (opcional)",
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=640,
        help="Resolução de entrada quadrada da rede neural (padrão: 640)",
    )
    parser.add_argument(
        "--no-simplify",
        action="store_true",
        help="Desativar onnxslim / simplify de grafo",
    )
    parser.add_argument(
        "--half",
        action="store_true",
        help="Exportar em FP16 (Half precision)",
    )

    args = parser.parse_args()

    weights_path = Path(args.weights).resolve()
    output_path = Path(args.output).resolve() if args.output else None

    try:
        export_model(
            weights_path=weights_path,
            output_path=output_path,
            imgsz=args.imgsz,
            simplify=not args.no_simplify,
            half=args.half,
        )
    except Exception as e:
        print(f"[ERRO] Erro na exportação: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
