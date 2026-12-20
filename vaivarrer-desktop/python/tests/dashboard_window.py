"""Local Windows smoke test with two synthetic windows. No network or files."""
import ctypes
import tkinter as tk
import threading
import cv2
import numpy as np
from dashboard import thumbnail

root = tk.Tk()
root.title("VaiVarrer test")
root.geometry("480x270+140+160")
root.configure(bg="#00ff00")
overlay = tk.Toplevel(root)
overlay.geometry("200x120+190+200")
overlay.configure(bg="#ff0000")
overlay.attributes("-topmost", True)
root.update()
hwnd = ctypes.windll.user32.GetParent(root.winfo_id())
assert hwnd and thumbnail(hwnd, lambda: False) is None
passed = threading.Event()


def check():
    data = thumbnail(hwnd, lambda: True)
    assert data, "No frame"
    pixels = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    assert pixels[120, 120, 1] > 220
    assert not np.any((pixels[:, :, 2] > 220) & (pixels[:, :, 1] < 30))
    passed.set()


worker = threading.Thread(target=check, daemon=True)
root.after(400, worker.start)
root.after(2300, root.destroy)
root.mainloop()
assert passed.is_set()
print("Isolated window OK")
