"""
VaiVarrer AI Trainer - Treino de Alta Precisão (RTX 4060 Ti / GPU Dedicada)
=============================================================================
Configuração de treino "Champion Tier" para eliminar falsos positivos no FiveM
mantendo inferência instantânea (<50ms) na CPU do bot.

Dataset: Atlantic RP (516 imagens, original atlantic.zip).
"""

import argparse
import shutil
import sys
import time
from pathlib import Path
from ultralytics import YOLO

def train_model(
    model_name: str = "yolo11n.pt",
    epochs: int = 200,
    batch: int = 16,
    imgsz: int = 640,
    patience: int = 40,
    auto_export: bool = True,
):
    script_dir = Path(__file__).parent.resolve()
    dataset = script_dir / "dataset" / "data.yaml"

    if not dataset.exists():
        raise FileNotFoundError(f"Dataset não encontrado em: {dataset}")

    print("=" * 75)
    print(f"🚀 VaiVarrer AI Trainer - Início de Treino")
    print(f"📦 Arquitetura Base:   {model_name}")
    print(f"📁 Dataset:            {dataset}")
    print(f"🔄 Épocas:             {epochs} (paciência: {patience})")
    print(f"🖼️ Resolução (imgsz):  {imgsz}x{imgsz}")
    print(f"⚡ Batch size:         {batch}")
    print(f"🎯 Target Device:      GPU 0 (NVIDIA RTX 4060 Ti)")
    print("=" * 75)

    model = YOLO(model_name)

    results = model.train(
        data=str(dataset),
        epochs=epochs,
        patience=patience,
        imgsz=imgsz,
        batch=batch,
        device=0,             # GPU NVIDIA (RTX 4060 Ti)
        workers=0,            # ⚠️ 0 no Windows para evitar o erro de shared memory (código 1455)
        cache=False,          # Lê diretamente do disco NVMe
        amp=True,             # FP16 Automatic Mixed Precision (Tensor Cores)
        exist_ok=True,        # Grava sempre de forma limpa em runs/detect/train
        plots=True,
        # ─── Hiperparâmetros Anti-Ghost & Anti-Falsos Positivos ───
        erasing=0.0,          # ⚠️ 0.0 CRÍTICO: Não apagar pedaços do marcador (erasing estraga alvos pequenos)
        scale=0.3,            # ⚠️ Evita diminuir marcadores para ruído de 2px
        mosaic=1.0,           # Mosaico activo para diversidade nas épocas iniciais
        close_mosaic=30,      # ⚠️ Desativa mosaico nas últimas 30 épocas para convergência em imagens 1:1 reais de GTA V
        degrees=0.0,          # Marcadores assentam no plano horizontal (sem rotação vertical)
        flipud=0.0,           # Não inverter o mundo de pernas para o ar
        fliplr=0.5,           # Flip horizontal esquerda/direita (ótimo para espelhamento de ruas)
        translate=0.1,        # Pequenas variações de posição
        hsv_h=0.015,
        hsv_s=0.7,
        hsv_v=0.4,            # Variações robustas de iluminação (dia/noite/sombras do GTA)
        perspective=0.0005,
        # ─── Loss Weights & Regularização ───
        box=7.5,              # Precisão cirúrgica de bounding box (mira centrada ao milímetro)
        cls=1.0,              # ⚠️ 1.0 (era 0.5): dá prioridade forte a distinguir marcador vs asfalto/chão
        dfl=1.5,              # Distribution Focal Loss para arestas nítidas
        optimizer="auto",
        weight_decay=0.0005,
        warmup_epochs=5,
        cos_lr=True,          # Decaimento suave por Cosseno para encontrar o mínimo global perfeito
        save=True,
        save_period=25,
    )

    best_pt = script_dir / "runs" / "detect" / "train" / "weights" / "best.pt"
    print("\n" + "=" * 75)
    print("✅ Treino concluído com sucesso!")
    print(f"📁 Pesos PyTorch guardados em: {best_pt}")

    if auto_export and best_pt.exists():
        print("\n⚙️ A iniciar exportação automática para ONNX...")
        try:
            from export_onnx import export_model
            output_onnx = script_dir / "best.onnx"
            exported = export_model(
                weights_path=best_pt,
                output_path=output_onnx,
                imgsz=imgsz,
                simplify=True,
                half=False,
            )
            print(f"🎉 Modelo ONNX otimizado gerado com sucesso: {exported}")
            print(f"💡 Podes agora copiar este 'best.onnx' para 'vaivarrer-desktop/python/best.onnx'.")
        except Exception as e:
            print(f"⚠️ Erro ao exportar automaticamente para ONNX: {e}")
            print("💡 Podes correr manualmente: python export_onnx.py")

    print("=" * 75)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="VaiVarrer AI Trainer")
    parser.add_argument(
        "--model",
        type=str,
        default="yolo11n.pt",
        help="Arquitetura base (yolo11n.pt [Recomendado], yolov8s.pt, yolov8n.pt)",
    )
    parser.add_argument("--epochs", type=int, default=200, help="Número de épocas (padrão: 200)")
    parser.add_argument("--batch", type=int, default=16, help="Batch size (padrão: 16)")
    parser.add_argument("--imgsz", type=int, default=640, help="Resolução de treino (padrão: 640)")
    parser.add_argument("--patience", type=int, default=40, help="Paciência de early stopping (padrão: 40)")
    parser.add_argument("--no-export", action="store_true", help="Não exportar automaticamente para ONNX")

    args = parser.parse_args()

    train_model(
        model_name=args.model,
        epochs=args.epochs,
        batch=args.batch,
        imgsz=args.imgsz,
        patience=args.patience,
        auto_export=not args.no_export,
    )
