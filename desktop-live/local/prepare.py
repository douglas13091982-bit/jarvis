"""Build-time only: create a self-contained Windows voice runtime for electron-builder."""

import hashlib
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

src = Path(__file__).resolve().parent
root = src.parent / "dist-electron" / "voice"
cache = src.parent / "dist-electron" / "assets"
cache.mkdir(exist_ok=True, parents=True)
if root.exists():
    shutil.rmtree(root)
root.mkdir()
base = "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
assets = [
    (
        "https://www.python.org/ftp/python/3.13.12/python-3.13.12-embed-amd64.zip",
        "76f238f606250c87c6beac75dccd35ee99070a13490555936abb6cb64ecce3d0",
    ),
    (
        base + "asr-models/silero_vad.onnx",
        "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6",
    ),
    (
        base + "asr-models/sherpa-onnx-whisper-tiny.tar.bz2",
        "c46116994e539aa165266d96b325252728429c12535eb9d8b6a2b10f129e66b1",
    ),
    (
        base + "tts-models/vits-piper-pt_BR-faber-medium.tar.bz2",
        "7add3f923ad6bc25ca8a192805fd1a64d1b3893e4611c4a9719545a825039a83",
    ),
]


def unpack(item):
    url, checksum = item
    file = cache / url.split("/")[-1]
    for n in range(3):
        try:
            if not file.exists():
                urllib.request.urlretrieve(url, file)
            if hashlib.sha256(file.read_bytes()).hexdigest() != checksum:
                raise ValueError("SHA-256 incorreto: " + file.name)
            break
        except Exception:
            file.unlink(missing_ok=True)
            if n == 2:
                raise
            time.sleep(3)
    if file.suffix == ".zip":
        with zipfile.ZipFile(file) as z:
            z.extractall(root)
    elif file.suffix == ".bz2":
        with tarfile.open(file) as archive:
            for m in archive:
                if "whisper" in file.name and not m.name.endswith((".int8.onnx", "-tokens.txt")):
                    continue
                archive.extract(m, root, filter="data")
    else:
        shutil.copyfile(file, root / file.name)
    print("Verified", file.name, flush=True)


def install():
    subprocess.run(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--no-compile",
            "--no-deps",
            "--disable-pip-version-check",
            "--no-warn-script-location",
            "-r",
            str(src / "requirements.txt"),
            "-t",
            str(root / "packages"),
        ],
        check=True,
    )


with ThreadPoolExecutor(5) as pool:
    install_task = pool.submit(install)
    list(pool.map(unpack, assets))
    install_task.result()

(root / "python313._pth").write_text("python313.zip\n.\npackages\n", encoding="ascii")
for name in ("voice.py", "NOTICE.md"):
    shutil.copyfile(src / name, root / name)
subprocess.run(
    [str(root / "python.exe"), "-I", "-B", "voice.py", "--test"], cwd=root, check=True, timeout=110
)
