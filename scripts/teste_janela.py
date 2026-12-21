"""Teste manual no Windows ou em runner isolado, sem dados reais nem chamadas de IA."""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path


def janela() -> None:
    import clr

    clr.AddReference("System.Windows.Forms")
    from System.Windows.Forms import Application, Button, Form, TextBox

    tela = Form()
    tela.Text = "Teste local Jarvis"
    tela.TopMost = True
    campo = TextBox()
    campo.AccessibleName = "Entrada"
    campo.Width = 230
    botao = Button()
    botao.Text = "Conferir"
    botao.Top = 60

    def conferir(*args):
        if campo.Text == "Olá, teste!":
            botao.Text = "Pronto"

    botao.Click += conferir
    tela.Controls.Add(campo)
    tela.Controls.Add(botao)
    tela.Shown += lambda *_: print(tela.Handle.ToInt64(), flush=True)
    Application.Run(tela)


def testar() -> None:
    from jarvis.os_integration import windows
    from jarvis.os_integration.desktop import Alvo, DesktopWindows, Recusado

    with subprocess.Popen(
        [sys.executable, str(Path(__file__).resolve()), "--janela"], stdout=subprocess.PIPE
    ) as processo:
        try:
            hwnd = int(processo.stdout.readline())
            alvo = Alvo(windows.Window("python.exe", "Teste local Jarvis", hwnd), processo.pid)
            motor = DesktopWindows()
            time.sleep(0.8)
            motor.focar(alvo)

            def validar():
                motor.conferir(alvo)

            def achar(tipo, nome):
                for item in motor.listar(alvo, validar):
                    if item.tipo == tipo and item.nome == nome:
                        return item
                raise AssertionError(f"Controle ausente: {tipo} {nome}")

            campo = achar("Edit", "Entrada")
            assert motor.imagem(alvo).startswith(b"\x89PNG")
            print("Captura da janela OK")
            print(motor.agir(alvo, campo, "escrever", "Olá, teste!", validar))
            try:
                motor.agir(alvo, campo, "escrever", "Outro texto", validar)
            except Recusado as erro:
                assert "já contém" in str(erro)
            else:
                raise AssertionError("Não preservou o rascunho")
            botao = achar("Button", "Conferir")
            print(motor.agir(alvo, botao, "apontar", "", validar))
            print(motor.agir(alvo, botao, "clicar", "", validar))
            time.sleep(0.5)
            achar("Button", "Pronto")
            print("Leitura, imagem, escrita, proteção do rascunho, ponteiro e clique OK")
        finally:
            processo.terminate()


if __name__ == "__main__":
    if sys.argv[1:] == ["--janela"]:
        janela()
    else:
        testar()
