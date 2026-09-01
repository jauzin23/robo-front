import os
import threading
import time
import tkinter as tk
from tkinter import filedialog, messagebox, ttk

try:
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None


TARGET_FPS = 2


class FrameExtractorApp:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("Extrair imagens do MP4")
        self.root.geometry("640x360")
        self.root.minsize(640, 360)

        self.video_path = tk.StringVar()
        self.output_dir = tk.StringVar()
        self.status_text = tk.StringVar(value="Selecione um arquivo .mp4 para começar.")
        self.progress_value = tk.IntVar(value=0)
        self.progress_max = tk.IntVar(value=100)

        self._build_ui()

    def _build_ui(self) -> None:
        container = ttk.Frame(self.root, padding=16)
        container.pack(fill=tk.BOTH, expand=True)

        title = ttk.Label(container, text="Extrair frames do vídeo", font=("Segoe UI", 16, "bold"))
        title.pack(anchor="w", pady=(0, 12))

        video_row = ttk.Frame(container)
        video_row.pack(fill=tk.X, pady=6)
        ttk.Label(video_row, text="Arquivo .mp4:", width=14).pack(side=tk.LEFT)
        ttk.Entry(video_row, textvariable=self.video_path).pack(side=tk.LEFT, fill=tk.X, expand=True, padx=(0, 8))
        ttk.Button(video_row, text="Procurar", command=self.choose_video).pack(side=tk.LEFT)

        output_row = ttk.Frame(container)
        output_row.pack(fill=tk.X, pady=6)
        ttk.Label(output_row, text="Pasta de saída:", width=14).pack(side=tk.LEFT)
        ttk.Entry(output_row, textvariable=self.output_dir).pack(side=tk.LEFT, fill=tk.X, expand=True, padx=(0, 8))
        ttk.Button(output_row, text="Escolher", command=self.choose_output_dir).pack(side=tk.LEFT)

        options_row = ttk.Frame(container)
        options_row.pack(fill=tk.X, pady=(10, 4))
        ttk.Label(options_row, text=f"Taxa de extração: {TARGET_FPS} frames por segundo").pack(anchor="w")

        self.progress = ttk.Progressbar(container, maximum=100, variable=self.progress_value)
        self.progress.pack(fill=tk.X, pady=(12, 4))

        ttk.Label(container, textvariable=self.status_text, wraplength=600).pack(anchor="w", pady=(4, 10))

        actions = ttk.Frame(container)
        actions.pack(fill=tk.X, pady=6)
        self.start_button = ttk.Button(actions, text="Extrair frames", command=self.start_extraction)
        self.start_button.pack(side=tk.LEFT)
        ttk.Button(actions, text="Sair", command=self.root.destroy).pack(side=tk.RIGHT)

        note = ttk.Label(
            container,
            text="Os frames são salvos como PNG na pasta escolhida. Se a pasta estiver vazia, será criada ao lado do vídeo.",
            wraplength=600,
        )
        note.pack(anchor="w", pady=(16, 0))

    def choose_video(self) -> None:
        path = filedialog.askopenfilename(
            title="Selecione um vídeo MP4",
            filetypes=[("Vídeos MP4", "*.mp4"), ("Todos os arquivos", "*.*")],
        )
        if not path:
            return
        self.video_path.set(path)
        if not self.output_dir.get():
            base_name = os.path.splitext(os.path.basename(path))[0]
            suggested = os.path.join(os.path.dirname(path), f"{base_name}_frames_{TARGET_FPS}fps")
            self.output_dir.set(suggested)
        self.status_text.set("Vídeo carregado. Escolha a pasta de saída e clique em Extrair frames.")

    def choose_output_dir(self) -> None:
        path = filedialog.askdirectory(title="Escolha a pasta de saída")
        if path:
            self.output_dir.set(path)

    def start_extraction(self) -> None:
        if cv2 is None:
            messagebox.showerror(
                "Dependência ausente",
                "A biblioteca opencv-python não está instalada. Execute: pip install opencv-python",
            )
            return

        video_path = self.video_path.get().strip()
        output_dir = self.output_dir.get().strip()

        if not video_path:
            messagebox.showwarning("Arquivo ausente", "Selecione um arquivo .mp4 primeiro.")
            return
        if not video_path.lower().endswith(".mp4"):
            messagebox.showwarning("Formato inválido", "Selecione um arquivo .mp4.")
            return
        if not os.path.isfile(video_path):
            messagebox.showwarning("Arquivo inválido", "O arquivo de vídeo selecionado não existe.")
            return
        if not output_dir:
            messagebox.showwarning("Pasta ausente", "Escolha uma pasta de saída.")
            return

        self.start_button.config(state=tk.DISABLED)
        self.progress_value.set(0)
        self.status_text.set("Iniciando extração...")

        thread = threading.Thread(
            target=self._extract_frames,
            args=(video_path, output_dir),
            daemon=True,
        )
        thread.start()

    def _extract_frames(self, video_path: str, output_dir: str) -> None:
        capture = None
        try:
            os.makedirs(output_dir, exist_ok=True)
            # Use FFMPEG backend for better stability with H.264
            capture = cv2.VideoCapture(video_path, cv2.CAP_FFMPEG)
            if not capture.isOpened():
                # Fallback to default if FFMPEG fails to open
                capture = cv2.VideoCapture(video_path)
                if not capture.isOpened():
                    raise RuntimeError("Não foi possível abrir o vídeo.")

            frame_count = capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0
            source_fps = capture.get(cv2.CAP_PROP_FPS) or 0
            if source_fps <= 0:
                source_fps = 30.0

            duration_ms = (frame_count / source_fps) * 1000.0 if frame_count > 0 else 0.0
            frame_interval_ms = 1000.0 / TARGET_FPS
            total_frames = max(1, int((duration_ms / 1000.0) * TARGET_FPS)) if duration_ms > 0 else 1
            if total_frames <= 0:
                total_frames = 1

            base_name = os.path.splitext(os.path.basename(video_path))[0]
            saved_count = 0
            target_time_ms = 0.0
            current_frame_idx = 0
            fail_count = 0
            MAX_FAILS = 1000  # Aumentado para tentar atravessar grandes partes corrompidas

            print(f"Iniciando extração: {video_path}")
            print(f"FPS: {source_fps}, Total frames estimado: {frame_count}")

            while True:
                # Try to get timestamp from video properties
                current_time_ms = capture.get(cv2.CAP_PROP_POS_MSEC)
                # Fallback to calculation if property is not supported/reliable
                if current_time_ms <= 0 and current_frame_idx > 0:
                    current_time_ms = (current_frame_idx / source_fps) * 1000.0

                if current_time_ms >= target_time_ms:
                    success, frame = capture.read()
                    if not success:
                        fail_count += 1
                        if fail_count % 10 == 0: # Reduz log de erro para não poluir
                            print(f"Aviso: Falha ao LER frame {current_frame_idx} ({current_time_ms:.1f}ms). Tentativa {fail_count}/{MAX_FAILS}")
                        
                        # Se falhar muitas vezes, tenta um pulo maior (1 segundo)
                        jump = int(source_fps) if fail_count > 30 else 1
                        current_frame_idx += jump
                        capture.set(cv2.CAP_PROP_POS_FRAMES, current_frame_idx)
                        
                        if fail_count >= MAX_FAILS:
                            print(f"Erro Crítico: {fail_count} falhas consecutivas ao ler.")
                            break
                        continue
                    
                    fail_count = 0 # Reset on success
                    
                    frame_name = f"{base_name}_{saved_count:06d}.png"
                    frame_path = os.path.join(output_dir, frame_name)
                    if not cv2.imwrite(frame_path, frame):
                        raise RuntimeError(f"Falha ao salvar o frame {saved_count}.")

                    saved_count += 1
                    target_time_ms += frame_interval_ms
                    
                    # Update progress
                    progress = min(100, int((saved_count / total_frames) * 100)) if total_frames > 0 else 0
                    self.root.after(0, self._update_progress, progress, f"Salvando frames... {saved_count} extraídos")
                else:
                    success = capture.grab()
                    if not success:
                        fail_count += 1
                        if fail_count % 10 == 0:
                            print(f"Aviso: Falha ao PULAR frame {current_frame_idx}. Tentativa {fail_count}/{MAX_FAILS}")
                        
                        jump = int(source_fps) if fail_count > 30 else 1
                        current_frame_idx += jump
                        capture.set(cv2.CAP_PROP_POS_FRAMES, current_frame_idx)
                        
                        if fail_count >= MAX_FAILS:
                            print(f"Erro Crítico: {fail_count} falhas consecutivas ao pular frames.")
                            break
                        continue
                    fail_count = 0

                current_frame_idx += 1

            print(f"Extração finalizada em {time.strftime('%H:%M:%S')}. Total salvo: {saved_count} frames.")
            self.root.after(0, self._finish_success, saved_count, output_dir)
        except Exception as exc:  # pragma: no cover
            self.root.after(0, self._finish_error, str(exc))
        finally:
            if capture is not None:
                capture.release()

    def _update_progress(self, progress: int, message: str) -> None:
        self.progress_value.set(progress)
        self.status_text.set(message)

    def _finish_success(self, saved_count: int, output_dir: str) -> None:
        self.progress_value.set(100)
        self.status_text.set(f"Concluído. {saved_count} frames salvos em: {output_dir}")
        self.start_button.config(state=tk.NORMAL)
        messagebox.showinfo("Concluído", f"{saved_count} frames foram salvos em:\n{output_dir}")

    def _finish_error(self, error_message: str) -> None:
        self.start_button.config(state=tk.NORMAL)
        self.status_text.set("Erro ao extrair frames.")
        messagebox.showerror("Erro", error_message)


def main() -> None:
    root = tk.Tk()
    try:
        ttk.Style().theme_use("clam")
    except tk.TclError:
        pass
    FrameExtractorApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
