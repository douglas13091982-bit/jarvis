"""Smoke test da comunicação real com o executável, sem credenciais e sem áudio."""

import json
import subprocess
from pathlib import Path

exe = Path("dist-engine/JarvisEngine/JarvisEngine.exe").resolve()
result = subprocess.run(
    [str(exe)],
    input='{"id":1,"action":"settings"}\n',
    capture_output=True,
    text=True,
    encoding="utf-8",
    timeout=60,
)
assert result.returncode == 0, "Motor não iniciou ou não encerrou corretamente"
messages = [json.loads(line) for line in result.stdout.splitlines()]
assert any(m.get("event") == "engine" and m.get("connected") for m in messages)
response = next(m["response"] for m in messages if m.get("id") == 1)
assert response["ok"] and "permissions" in response["settings"], response
print("Protocolo OK")
