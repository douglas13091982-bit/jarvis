# ruff: noqa: F821
from pathlib import Path
from PyInstaller.utils.hooks import collect_all

root = Path(SPECPATH).resolve().parent
src = root / "src"
datas = [(str(src / "jarvis" / "avisos"), "jarvis/avisos")]
binaries = []
hiddenimports = []
for package in ("google.genai", "pyaudio", "playwright", "send2trash", "pypdf", "docx", "openpyxl"):
    d, b, h = collect_all(package)
    datas += d
    binaries += b
    hiddenimports += h
a = Analysis([str(root / "packaging" / "engine_entry.py")], pathex=[str(src)],
             binaries=binaries, datas=datas, hiddenimports=hiddenimports,
             hookspath=[], runtime_hooks=[], excludes=["webview", "tkinter", "pytest"])
pyz = PYZ(a.pure)
# Console necessário para o protocolo de pipes; Electron inicia com windowsHide.
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="JarvisEngine", console=True,
          debug=False, strip=False, upx=False)
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name="JarvisEngine")
