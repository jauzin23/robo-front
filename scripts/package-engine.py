"""Build the complete runtime. The desktop executable is the trust anchor."""
from pathlib import Path
import sys
import zipfile
import subprocess
from hashlib import sha256
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

root = Path(sys.argv[1])
check = subprocess.check_output([root / "vaivarrer-bot.exe", "--engine-check"], timeout=60)
if b"VV_ENGINE_PROTOCOL=2" not in check:
    raise RuntimeError("Engine lacks dashboard or diagnostics")
archive = root.parent / "engine.zip"
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as out:
    for path in sorted(root.rglob("*")):
        if path.is_file():
            out.write(path, path.relative_to(root))
# Per-build key, pinned in the same Go binary. Not publisher authentication.
key = Ed25519PrivateKey.generate()
digest = sha256(archive.read_bytes()).digest()
archive.with_suffix(".sig").write_bytes(key.public_key().public_bytes_raw() + key.sign(digest))
print("Engine SHA256", digest.hex())
