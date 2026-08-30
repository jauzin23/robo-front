from ultralytics import YOLO

if __name__ == "__main__":
    model = YOLO("yolov8n.pt")

    model.train(
        data="C:/PROGRAMATION/robo-front/vaivarrer-desktop/python/TREINAR AI/dataset/data.yaml",
        epochs=300,
        patience=40,
        imgsz=640,
        batch=32,
        device=0,
        workers=4
    )
