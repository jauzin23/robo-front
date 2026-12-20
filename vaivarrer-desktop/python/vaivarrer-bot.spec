# -*- mode: python ; coding: utf-8 -*-
import os
from PyInstaller.utils.hooks import collect_data_files
from PyInstaller.utils.hooks import collect_dynamic_libs
from PyInstaller.utils.hooks import collect_submodules
from PyInstaller.utils.hooks import collect_all
from PyInstaller.utils.hooks import copy_metadata

# Modelos locais NUNCA são empacotados na build de produção (100% segurança e leveza)
# Em produção, os modelos são entregues via API e desencriptados 100% em RAM
datas = []

binaries = []

hiddenimports = [
    "dashboard", "windows_capture",
    'onnxruntime',
    'cv2',
    'mss',
    'keyboard',
    'win32gui',
    'win32api',
    'win32con',
    'cryptography.hazmat.primitives.ciphers.aead',
    'cryptography.hazmat.backends.openssl',
]

# ONNX Runtime
try:
    tmp_ret = collect_all('onnxruntime')
    datas += tmp_ret[0]
    binaries += tmp_ret[1]
    hiddenimports += tmp_ret[2]
except Exception:
    pass

# OpenCV
datas += collect_data_files('cv2')
try:
    datas += copy_metadata('opencv-python')
except Exception:
    try:
        datas += copy_metadata('opencv-python-headless')
    except Exception:
        pass
binaries += collect_dynamic_libs('cv2')
hiddenimports += collect_submodules('cv2')

# Cryptography
tmp_ret = collect_all('cryptography')
datas += tmp_ret[0]
binaries += tmp_ret[1]
hiddenimports += tmp_ret[2]

# RapidOCR (motor de visão OCR leve)
try:
    tmp_ret = collect_all('rapidocr_onnxruntime')
    datas += tmp_ret[0]
    binaries += tmp_ret[1]
    hiddenimports += tmp_ret[2]
except Exception:
    pass

# Exclusões agressivas de pacotes não utilizados que inflam o binário
excludes = [
    'torch',
    'torchvision',
    'ultralytics',
    'sympy',
    'matplotlib',
    'scipy',
    'pandas',
    'IPython',
    'notebook',
    'jupyter',
    'pytest',
    'pydoc',
    'doctest',
    'test',
    'tests',
    'tkinter',
    '_tkinter',
    'tcl',
    'tk',
    'PIL.ImageQt',
    'PyQt5',
    'PySide2',
    'PySide6',
    'wx',
    'curses',
    'distutils',
]

a = Analysis(
    ['main.py'],
    pathex=[],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    noarchive=False,
    optimize=2,
)

pyz = PYZ(a.pure, optimize=2)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='vaivarrer-bot',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=os.path.join(os.path.dirname(os.path.abspath(SPEC)), '..', 'build', 'windows', 'icon.ico'),
)


coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=['opencv*.dll', 'libopenblas*.dll', 'onnxruntime*.dll'],
    name='vaivarrer-bot',
)
