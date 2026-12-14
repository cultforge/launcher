"""Freeze sidecar/client.py with Nuitka (one file) into src-tauri/resources/
(client.exe on Windows, client on macOS/Linux), where tauri.*.conf.json bundles it.

Run with the Python that has the helper's dependencies (3.12):
    python -m pip install -r sidecar/requirements.txt nuitka ordered-set zstandard
    python scripts/freeze-sidecar.py          # npm run sidecar:freeze does this on Windows
"""
from __future__ import annotations

import importlib.util
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist-sidecar"
RES = ROOT / "src-tauri" / "resources"
WIN = sys.platform == "win32"
NAME = "client.exe" if WIN else "client"

args = [
    sys.executable, "-m", "nuitka",
    "--onefile",
    "--lto=yes",
    # Unpack once into a cache folder and reuse it (Nuitka re-checks every file's
    # CRC on start and rewrites changed ones) instead of a fresh temp unpack per launch.
    "--onefile-cache-mode=cached",
    "--onefile-tempdir-spec={CACHE_DIR}/CultForge-helper",
    "--include-package=ctfgsdk",
    "--include-package=uvicorn",
    "--include-package=fastapi",
    "--include-package=starlette",
    "--include-package=pydantic",
    "--include-package=httpx",
    "--include-package=anyio",
    "--include-package=websockets",
    "--include-module=httptools",
    "--include-module=h11",
    "--include-module=sniffio",
    "--nofollow-import-to=tkinter",
    "--nofollow-import-to=unittest",
    "--assume-yes-for-downloads",
    f"--output-filename={NAME}",
    f"--output-dir={OUT}",
    "--remove-output",
]
# Newer anyio dropped sniffio, so a fresh install may lack it; Nuitka refuses an include it cannot find.
args = [a for a in args if not a.startswith("--include-module=") or importlib.util.find_spec(a.split("=", 1)[1])]
if WIN:
    args += [
        "--msvc=latest",
        "--windows-console-mode=disable",
        f"--windows-icon-from-ico={ROOT / 'src-tauri' / 'icons' / 'icon.ico'}",
    ]
args.append(str(ROOT / "sidecar" / "client.py"))

OUT.mkdir(exist_ok=True)
RES.mkdir(parents=True, exist_ok=True)
(OUT / NAME).unlink(missing_ok=True)
print("Freezing sidecar/client.py ->", OUT / NAME, flush=True)
subprocess.run(args, check=True, cwd=ROOT)
if not (OUT / NAME).is_file():
    raise SystemExit(f"Nuitka finished but {OUT / NAME} is missing")
shutil.copy2(OUT / NAME, RES / NAME)
print(f"Copied to {RES / NAME} ({(RES / NAME).stat().st_size / 1e6:.1f} MB)")
