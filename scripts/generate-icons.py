#!/usr/bin/env python3
import os
from PIL import Image

def main():
    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    desktop_dir = os.path.join(root_dir, "vaivarrer-desktop")
    logo_path = os.path.join(desktop_dir, "frontend", "public", "app-logo.png")
    if not os.path.exists(logo_path):
        logo_path = os.path.join(desktop_dir, "logo.png")
    ico_dest = os.path.join(desktop_dir, "build", "windows", "icon.ico")
    appicon_dest = os.path.join(desktop_dir, "build", "appicon.png")

    if not os.path.exists(logo_path):
        print(f"Error: logo file not found at {logo_path}")
        return 1

    print(f"Loading logo: {logo_path}")
    img = Image.open(logo_path).convert("RGBA")

    # Generate multi-resolution ICO for Windows
    sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    os.makedirs(os.path.dirname(ico_dest), exist_ok=True)
    img.save(ico_dest, format="ICO", sizes=sizes)
    print(f"Saved {ico_dest} with {len(sizes)} resolutions ({os.path.getsize(ico_dest)} bytes)")

    # Generate appicon.png (high resolution 512x512 with high quality resampling)
    appicon_img = img.resize((512, 512), Image.Resampling.LANCZOS)
    appicon_img.save(appicon_dest, format="PNG")
    print(f"Saved {appicon_dest} ({os.path.getsize(appicon_dest)} bytes)")

    return 0

if __name__ == "__main__":
    exit(main())
