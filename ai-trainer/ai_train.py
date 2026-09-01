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
        patience=40,
        imgsz=640,
        batch=32,
        device=0,
        workers=4,
        # Augmentação explícita para GTA V (dia/noite, distância)
        hsv_h=0.015,
        hsv_s=0.7,
        hsv_v=0.4,
        degrees=0.0,       # marcadores GTA não rodam
        flipud=0.0,        # nunca invertidos verticalmente
        fliplr=0.5,        # flip horizontal útil
        scale=0.6,         # variação de escala (marcador perto/longe)
        translate=0.1,
        mosaic=1.0,
        perspective=0.0005,
        # Regularização & scheduler
        weight_decay=0.0005,
        warmup_epochs=3,
        cos_lr=True,
    )
