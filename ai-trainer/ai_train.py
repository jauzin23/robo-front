from pathlib import Path
from ultralytics import YOLO

if __name__ == "__main__":
    # Caminho relativo ao script (nunca absoluto!)
    script_dir = Path(__file__).parent
    dataset = script_dir / "dataset" / "data.yaml"

    model = YOLO("yolov8s.pt")  # upgrade: n → s para melhor acurácia

    model.train(
        data=str(dataset),
        epochs=300,
        patience=50,
        imgsz=640,
        batch=32,          # 16GB VRAM acomoda batch 32-64 tranquilamente
        device=0,
        workers=8,         # Máximo throughput de CPU para alimentar a GPU
        cache="ram",       # Cache do dataset inteiro em RAM para treino ultra-rápido
        amp=True,          # Automatic Mixed Precision (FP16 na RTX 4060 Ti)
        plots=True,
        # Augmentação refinada para GTA V (iluminação, dia/noite, distâncias)
        hsv_h=0.015,
        hsv_s=0.7,
        hsv_v=0.4,
        degrees=0.0,       # Marcadores no chão/parede mantêm orientação vertical
        flipud=0.0,        # Não inverter verticalmente
        fliplr=0.5,        # Flip horizontal para cobrir ambos os lados
        scale=0.6,         # Variação de escala de distância (perto e longe)
        translate=0.1,
        mosaic=1.0,
        perspective=0.0005,
        # Regularização & Optimizer
        optimizer="auto",
        weight_decay=0.0005,
        warmup_epochs=5,
        cos_lr=True,       # Cosine learning rate decay
    )

    # ─── Auto-exportação para ONNX (formato de produção de alta velocidade) ───
    print("\n📦 A exportar modelo treinado para ONNX de alta performance...")
    best_weights = script_dir / "runs" / "detect" / "train" / "weights" / "best.pt"
    export_target = best_weights if best_weights.exists() else model
    try:
        if isinstance(export_target, Path):
            yolo_export = YOLO(str(export_target))
            onnx_path = yolo_export.export(format="onnx", imgsz=640, simplify=True)
        else:
            onnx_path = export_target.export(format="onnx", imgsz=640, simplify=True)
        print(f"✅ Modelo ONNX gerado com sucesso: {onnx_path}")
        print("💡 Carrega este ficheiro .onnx no painel de administração.")
    except Exception as e:
        print(f"⚠️ Não foi possível auto-exportar para ONNX: {e}")
