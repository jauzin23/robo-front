"""
OCR Tester - FiveM "Ações restantes"
GUI simples com Gradio

Funcionalidades:
- Colar print do clipboard (botão)
- Carregar imagem do disco
- Ajustar zona de crop (sliders)
- Ajustar upscale, threshold, invert, blur
- Ver preview da imagem processada em tempo real
- Correr OCR e ver o resultado + confiança
- Extrai automaticamente o número de ações restantes
"""

import re
import cv2
import numpy as np
from PIL import Image
import gradio as gr
from rapidocr_onnxruntime import RapidOCR

# Inicializa o motor uma vez
ocr_engine = RapidOCR()


def pil_to_cv2(pil_img):
    """Converte PIL Image para OpenCV (BGR)"""
    if pil_img is None:
        return None
    rgb = np.array(pil_img.convert("RGB"))
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)


def cv2_to_pil(cv_img):
    """Converte OpenCV para PIL"""
    if len(cv_img.shape) == 2:
        return Image.fromarray(cv_img)
    rgb = cv2.cvtColor(cv_img, cv2.COLOR_BGR2RGB)
    return Image.fromarray(rgb)


def crop_relative(img, top, bottom, left, right):
    h, w = img.shape[:2]
    y1 = int(h * top)
    y2 = int(h * bottom)
    x1 = int(w * left)
    x2 = int(w * right)
    # Garante que não fica vazio
    y1, y2 = max(0, y1), min(h, y2)
    x1, x2 = max(0, x1), min(w, x2)
    if y2 <= y1 or x2 <= x1:
        return img
    return img[y1:y2, x1:x2]


def preprocess(img, upscale=3, threshold=150, use_threshold=True, invert=True, blur=0):
    if img is None:
        return None

    # Upscale
    if upscale > 1:
        img = cv2.resize(img, None, fx=upscale, fy=upscale, interpolation=cv2.INTER_CUBIC)

    # Gray
    if len(img.shape) == 3:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    else:
        gray = img.copy()

    # Blur
    if blur and blur > 0:
        k = int(blur)
        if k % 2 == 0:
            k += 1
        gray = cv2.GaussianBlur(gray, (k, k), 0)

    # Threshold
    if use_threshold and threshold > 0:
        _, binary = cv2.threshold(gray, int(threshold), 255, cv2.THRESH_BINARY)
    else:
        binary = gray

    # Invert
    if invert:
        binary = cv2.bitwise_not(binary)

    return binary


def extract_number(text: str):
    """Tenta extrair o número de ações restantes"""
    if not text:
        return None

    # Padrões comuns
    patterns = [
        r"[Aa][cç][oõ]es?\s*restantes?\s*[:\-]?\s*(\d+)",
        r"restantes?\s*[:\-]?\s*(\d+)",
        r"(\d+)\s*/\s*[Rr]az",
        r"\b(\d{1,4})\b",  # fallback: qualquer número de 1-4 dígitos
    ]

    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            return int(m.group(1))
    return None


def process_and_ocr(image, top, bottom, left, right, upscale, threshold, use_thresh, invert, blur):
    if image is None:
        return None, None, "Nenhuma imagem carregada.", None

    cv_img = pil_to_cv2(image)
    if cv_img is None:
        return None, None, "Erro ao converter imagem.", None

    # Crop
    cropped = crop_relative(cv_img, top, bottom, left, right)

    # Preprocess
    processed = preprocess(
        cropped,
        upscale=upscale,
        threshold=threshold,
        use_threshold=use_thresh,
        invert=invert,
        blur=blur
    )

    # OCR
    result, _ = ocr_engine(processed)
    if not result:
        full_text = "(nenhum texto detetado)"
        conf = 0.0
    else:
        texts = [line[1] for line in result]
        confs = [line[2] for line in result]
        full_text = " ".join(texts)
        conf = float(np.mean(confs)) if confs else 0.0

    # Extrair número
    number = extract_number(full_text)

    info = f"Texto completo: {full_text}\n\nConfiança média: {conf:.3f}"
    if number is not None:
        info += f"\n\n[OK] Número extraído: {number}"
    else:
        info += "\n\n[AVISO] Não consegui extrair o número automaticamente"

    # Previews
    cropped_pil = cv2_to_pil(cropped)
    processed_pil = cv2_to_pil(processed)

    return cropped_pil, processed_pil, info, number


def load_from_clipboard():
    """Tenta obter imagem do clipboard (funciona melhor no Windows/macOS local)"""
    try:
        from PIL import ImageGrab
        img = ImageGrab.grabclipboard()
        if img is not None:
            return img
        return None
    except Exception as e:
        print(f"Clipboard error: {e}")
        return None


# ====================== GUI ======================

with gr.Blocks(title="FiveM OCR Tester - Ações Restantes", theme=gr.themes.Soft()) as demo:
    gr.Markdown("""
    # FiveM OCR Tester — Ações Restantes
    
    1. Carrega uma print **ou** cola do clipboard  
    2. Ajusta a zona (crop) e os parâmetros de pré-processamento  
    3. Clica em **Correr OCR**
    """)

    with gr.Row():
        with gr.Column(scale=1):
            input_image = gr.Image(type="pil", label="Imagem de entrada", height=300)

            with gr.Row():
                btn_clipboard = gr.Button("📋 Colar do Clipboard (Ctrl+V)", variant="secondary")
                btn_clear = gr.Button("🗑️ Limpar")

            gr.Markdown("### Zona de Crop (valores relativos 0→1)")
            with gr.Row():
                crop_top = gr.Slider(0.0, 1.0, value=0.94, step=0.005, label="Top")
                crop_bottom = gr.Slider(0.0, 1.0, value=1.0, step=0.005, label="Bottom")
            with gr.Row():
                crop_left = gr.Slider(0.0, 1.0, value=0.15, step=0.01, label="Left")
                crop_right = gr.Slider(0.0, 1.0, value=0.85, step=0.01, label="Right")

            gr.Markdown("### Pré-processamento")
            upscale = gr.Slider(1, 5, value=3, step=1, label="Upscale")
            threshold = gr.Slider(0, 255, value=150, step=5, label="Threshold")
            use_thresh = gr.Checkbox(value=True, label="Usar Threshold")
            invert = gr.Checkbox(value=True, label="Inverter cores")
            blur = gr.Slider(0, 9, value=0, step=1, label="Blur (0 = off)")

            btn_run = gr.Button("▶ Correr OCR", variant="primary", size="lg")

        with gr.Column(scale=1):
            cropped_out = gr.Image(label="Zona cortada", height=120)
            processed_out = gr.Image(label="Imagem processada (o que o OCR vê)", height=120)
            result_text = gr.Textbox(label="Resultado do OCR", lines=6)
            number_out = gr.Number(label="Número extraído (Ações restantes)", precision=0)

    # Eventos
    btn_run.click(
        fn=process_and_ocr,
        inputs=[input_image, crop_top, crop_bottom, crop_left, crop_right,
                upscale, threshold, use_thresh, invert, blur],
        outputs=[cropped_out, processed_out, result_text, number_out]
    )

    btn_clipboard.click(
        fn=load_from_clipboard,
        inputs=None,
        outputs=input_image
    )

    btn_clear.click(
        fn=lambda: None,
        inputs=None,
        outputs=input_image
    )

    # Atalho: quando a imagem muda, não corre automaticamente (só quando clicas no botão)
    # Se quiseres live preview, descomenta a linha abaixo:
    # input_image.change(fn=process_and_ocr, inputs=[...], outputs=[...])

if __name__ == "__main__":
    demo.launch(server_name="0.0.0.0", server_port=7860, share=False)