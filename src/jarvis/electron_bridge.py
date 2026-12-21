"""Motor do Jarvis para Electron: protocolo local JSON por stdin/stdout, sem porta de rede."""

from __future__ import annotations

import dataclasses
import json
import logging
import sys
import threading
import time
from typing import Any, TextIO

logger = logging.getLogger(__name__)


class Wire:
    """Emite eventos de várias threads sem misturar linhas de JSON."""

    def __init__(self, output: TextIO) -> None:
        self.output = output
        self.lock = threading.Lock()

    def emit(self, **data: Any) -> None:
        with self.lock:
            self.output.write(json.dumps(data, ensure_ascii=True) + "\n")
            self.output.flush()


class Observer:
    def __init__(self, wire: Wire) -> None:
        self.wire = wire
        self.last_level = 0.0

    def on_state(self, state: str) -> None:
        self.wire.emit(event="state", state=state)

    def on_level(self, level: float) -> None:
        now = time.monotonic()
        if level == 0 or now - self.last_level >= 0.05:
            self.last_level = now
            self.wire.emit(event="level", level=max(0.0, min(1.0, level)))

    def on_transcript(self, role: str, text: str) -> None:
        self.wire.emit(event="transcript", role=role, text=text[:16000])

    def on_tool(self, name: str, ok: bool) -> None:
        self.wire.emit(event="tool", name=name, ok=bool(ok))

    def on_latency(self, seconds: float) -> None:
        self.wire.emit(event="latency", seconds=seconds)

    def on_aviso_chave(self, message: str) -> None:
        self.on_transcript("sistema", message)
        self.on_state("offline")


class Bridge:
    def __init__(self, wire: Wire) -> None:
        from jarvis.controlador import Controlador

        self.wire = wire
        self.observer = Observer(wire)
        self.registry: Any = None
        self.chat: Any = None
        self.stop_failed = False
        self.controller = Controlador(self.observer, self.settings, self.live_factory)

    @staticmethod
    def settings() -> Any:
        from jarvis.config import Settings
        from jarvis.logging_setup import registrar_segredos

        # Não registrar transcrições de voz ou argumentos das ferramentas por padrão.
        settings = dataclasses.replace(Settings.from_env(exigir_chave=False), log_detalhado=False)
        registrar_segredos(settings.api_key, settings.elevenlabs_api_key)
        return settings

    def registry_for(self, settings: Any) -> Any:
        from jarvis.tools import ToolRegistry

        if self.registry is None:
            self.registry = ToolRegistry(settings)
        return self.registry

    def live_factory(self, settings: Any, observer: Observer) -> Any:
        from jarvis.assistants.live_assistant import LiveAssistant

        return LiveAssistant(settings, self.registry_for(settings), observer=observer)

    def public_settings(self) -> dict[str, Any]:
        from jarvis.ui import preferencias

        settings = self.settings()
        return {
            "configured": settings.has_api_key,
            "name": settings.user_name,
            "voice": settings.voice,
            "model": settings.live_model,
            "headphones": settings.headphones,
            "permissions": preferencias.carregar_permissoes(),
        }

    def dispatch(self, request: dict[str, Any]) -> dict[str, Any]:
        from jarvis import armazenamento, vozes
        from jarvis.tools import permissoes
        from jarvis.ui import preferencias

        action = request.get("action")
        if action == "settings":
            return {"ok": True, "settings": self.public_settings()}
        if action == "start":
            if self.stop_failed:
                return {"ok": False, "error": "Use Parar sessão antes de iniciar novamente."}
            if self.controller.rodando:
                return {"ok": True}
            if not self.settings().has_api_key:
                return {"ok": False, "error": "Configure a chave do Gemini primeiro."}
            self.observer.on_state("connecting")
            if not self.controller.iniciar():
                self.observer.on_state("idle")
                return {
                    "ok": False,
                    "error": "Não consegui iniciar a voz. Verifique a configuração.",
                }
            return {"ok": True}
        if action == "stop":
            stopped = self.controller.parar()
            if stopped and not self.stop_failed:
                self.observer.on_state("idle")
                return {"ok": True}
            self.stop_failed = True
            return {
                "ok": False,
                "error": "A sessão ainda está encerrando. Use Parar sessão se necessário.",
            }
        if action == "reset":
            if self.controller.rodando or self.stop_failed:
                return {"ok": False, "error": "Desative a voz antes de reiniciar a conversa."}
            self.chat = None
            return {"ok": True}
        if action == "configure":
            if self.controller.rodando or self.stop_failed:
                return {"ok": False, "error": "Desative a voz antes de salvar as configurações."}
            name, voice = request.get("name"), request.get("voice")
            headphones, permissions = request.get("headphones"), request.get("permissions")
            key = request.get("key")
            if (
                not preferencias.nome_valido(name)
                or not vozes.voz_valida(voice)
                or not isinstance(headphones, bool)
                or permissoes.validar(permissions) is None
                or (key is not None and not armazenamento.valor_seguro(key))
            ):
                return {"ok": False, "error": "Configurações inválidas."}
            if key and not armazenamento.salvar_segredos({armazenamento.GEMINI_API_KEY: key}):
                return {"ok": False, "error": "Não consegui salvar a chave."}
            if not preferencias.atualizar(
                {
                    "nome": name.strip(),
                    "voz": voice,
                    "fone": headphones,
                    "permissoes": permissions,
                }
            ):
                return {"ok": False, "error": "Não consegui salvar todas as preferências."}
            self.chat = None
            return {"ok": True, "settings": self.public_settings()}
        if action == "ask":
            if self.controller.rodando or self.stop_failed:
                return {"ok": False, "error": "Desative o microfone para conversar por texto."}
            text = request.get("text")
            if not isinstance(text, str) or not text.strip() or len(text) > 8000:
                return {"ok": False, "error": "Digite uma mensagem de até 8.000 caracteres."}
            settings = self.settings()
            if not settings.has_api_key:
                return {"ok": False, "error": "Configure a chave do Gemini primeiro."}
            from jarvis.assistants.text_assistant import TextAssistant

            self.observer.on_state("thinking")
            self.observer.on_transcript("voce", text)
            try:
                if self.chat is None:
                    self.chat = TextAssistant(settings, self.registry_for(settings))
                reply = self.chat.ask(text)
                self.observer.on_transcript("jarvis", reply)
                return {"ok": True, "text": reply[:16000]}
            finally:
                self.observer.on_state("idle")
        return {"ok": False, "error": "Ação desconhecida."}

    def close(self) -> None:
        self.controller.parar()


def main() -> None:
    # stdout é exclusivo do protocolo. Saída antiga de console não vira evento.
    wire = Wire(sys.stdout)
    sys.stdout = sys.stderr
    from jarvis.logging_setup import setup_logging

    setup_logging()
    bridge = Bridge(wire)
    wire.emit(event="engine", connected=True)
    try:
        for line in sys.stdin:
            if len(line) > 32000:
                continue
            try:
                request = json.loads(line)
                if not isinstance(request, dict) or type(request.get("id")) is not int:
                    continue
            except ValueError:
                continue
            try:
                response = bridge.dispatch(request)
            except Exception:  # noqa: BLE001
                logger.exception("Falha na comunicação interna do Jarvis")
                response = {"ok": False, "error": "Falha do motor. Consulte o log do Jarvis."}
            wire.emit(id=request["id"], response=response)
    finally:
        bridge.close()


if __name__ == "__main__":
    main()
