"""Controle restrito de janela, com testes sem teclado, tela ou Gemini reais."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock

import pytest

from jarvis.os_integration.desktop import Alvo, Controle, Recusado, elegivel
from jarvis.os_integration.windows import Window
from jarvis.tools.desktop_tools import AVISO, ControleLocal, DesktopTools, analisar_imagem


class Janela:
    def __init__(self):
        self.alvo = Alvo(Window("notepad.exe", "Notas", 44), 33)
        self.controles = [
            Controle((1, 2), "Edit", "Editor", "campo"),
            Controle((3, 4), "Button", "Editar", "menu"),
        ]
        self.acoes = []
        self.foco = True
        self.imagem = Mock(return_value=b"imagem")
        self.quadro = Mock(return_value=b"jpeg")

    def selecionar(self, processos):
        assert self.alvo.janela.process in processos
        return self.alvo

    def conferir(self, alvo):
        if not self.foco or alvo != self.alvo:
            raise Recusado("A janela mudou.")

    def focar(self, alvo):
        self.conferir(alvo)

    def listar(self, alvo, validar):
        self.conferir(alvo)
        validar()
        return self.controles

    def agir(self, alvo, controle, acao, texto, validar):
        self.conferir(alvo)
        validar()
        self.acoes.append((controle, acao, texto))
        return "Executado."


@pytest.fixture
def pc(monkeypatch):
    controle = ControleLocal()
    monkeypatch.setattr(controle, "vigiar", lambda n: None)
    return DesktopTools(
        Mock(return_value=True),
        Mock(return_value=True),
        Mock(return_value="Imagem"),
        Janela(),
        controle,
    )


def abrir(pc):
    resultado = pc.desktop_read("Notepad")
    assert resultado.startswith(AVISO)
    assert pc.controle.estado()["ativo"]
    return list(pc.itens)


def test_janela_e_confirmacao_exata(pc):
    campo, botao = abrir(pc)
    assert "Executado" in pc.desktop_action(campo, "escrever", "Olá!")
    assert "Olá!" in pc.confirmar.call_args.args[1]
    assert "antigo" in pc.desktop_action(botao, "clicar")
    assert len(pc.motor.acoes) == 1
    assert pc.confirmar.call_count == 2
    assert "Notas" not in str(pc.controle.estado())


def test_asterisco_de_edicao_mantem_sessao_so_na_mesma_janela(pc):
    campo, _ = abrir(pc)
    agir = pc.motor.agir

    def editar(*args):
        resposta = agir(*args)
        janela = replace(pc.motor.alvo.janela, title="*Notas")
        pc.motor.alvo = replace(pc.motor.alvo, janela=janela)
        return resposta

    pc.motor.agir = editar
    assert "*Notas" in pc.desktop_action(campo, "escrever", "Olá")
    assert pc.controle.estado()["ativo"]


def test_sem_permissao_ou_fora_da_lista(pc):
    pc.permitido.return_value = False
    assert "ERRO" in pc.desktop_read("notepad")
    for nome in ("WhatsApp", "cmd", "powershell", "Chrome", "Jarvis"):
        assert "Disponível" in pc.desktop_read(nome)
    pc.confirmar.assert_not_called()


def test_recusa_inicial(pc):
    pc.confirmar.return_value = False
    assert "recusada" in pc.desktop_read("notepad")
    assert not pc.itens and not pc.controle.estado()["ativo"]


def test_recusa_de_acao(pc):
    _, botao = abrir(pc)
    pc.confirmar.return_value = False
    assert "recusada" in pc.desktop_action(botao, "clicar")
    assert not pc.motor.acoes


@pytest.mark.parametrize("motivo", ["cancelar", "revogar", "expirar", "foco", "troca", "pid"])
def test_interromper_antes_de_agir(pc, motivo):
    _, botao = abrir(pc)

    def confirmar(*args):
        if motivo == "cancelar":
            pc.desktop_stop()
        elif motivo == "revogar":
            pc.permitido.return_value = False
        elif motivo == "expirar":
            pc.controle.sessao.fim = 0
        elif motivo == "foco":
            pc.motor.foco = False
        elif motivo == "troca":
            pc.motor.controles[1] = replace(pc.motor.controles[1], identidade=(55,))
        else:
            pc.motor.alvo = replace(pc.motor.alvo, pid=8)
        return True

    pc.confirmar.side_effect = confirmar
    assert "ERRO" in pc.desktop_action(botao, "clicar")
    assert not pc.motor.acoes and not pc.controle.estado()["ativo"]


def test_imagem_precisa_consentimento_adicional(pc):
    abrir(pc)
    pc.confirmar.return_value = False
    assert "não autorizada" in pc.desktop_vision("Qual a cor?")
    pc.motor.imagem.assert_not_called()
    pc.analisar.assert_not_called()


def test_imagem_em_memoria(pc):
    abrir(pc)
    assert pc.desktop_vision("Qual a cor?").startswith(AVISO)
    pc.analisar.assert_called_once_with(b"imagem", "Qual a cor?")
    assert "Google Gemini" in pc.confirmar.call_args.args[1]


def test_parar_antes_do_envio_da_imagem(pc):
    abrir(pc)
    pc.motor.imagem.side_effect = lambda alvo: pc.desktop_stop()
    assert "ERRO" in pc.desktop_vision("Descreva a janela")
    pc.analisar.assert_not_called()


def test_apontar_nao_clica(pc):
    _, botao = abrir(pc)
    assert "Executado" in pc.desktop_action(botao, "apontar")
    assert pc.motor.acoes == [(pc.motor.controles[1], "apontar", "")]
    assert pc.confirmar.call_count == 1


def test_entrada_invalida(pc):
    campo, botao = abrir(pc)
    for acao, texto in [("run", ""), ("escrever", "a\tb"), ("escrever", "a" * 1001)]:
        pc.desktop_action(campo, acao, texto)
    pc.desktop_action(botao, "escrever", "x")
    pc.desktop_action(campo, "clicar")
    assert not pc.motor.acoes


def test_gemini_recebe_so_uma_imagem_sem_ferramentas(monkeypatch):
    from google import genai

    cliente = MagicMock()
    monkeypatch.setattr(genai, "Client", cliente)
    gerar = cliente.return_value.__enter__.return_value.models.generate_content
    gerar.return_value.text = "Descrição"
    cfg = SimpleNamespace(api_key="teste", text_model="modelo-teste")
    assert analisar_imagem(cfg, b"png", "O que vê?") == "Descrição"
    argumentos = gerar.call_args.kwargs
    assert argumentos["model"] == cfg.text_model
    imagem, pergunta = argumentos["contents"]
    assert imagem.inline_data.mime_type == "image/png"
    assert imagem.inline_data.data == b"png"
    assert pergunta == "O que vê?"
    assert not argumentos["config"].tools


@pytest.mark.parametrize(
    "programa",
    ["cmd", "chrome", "msedge", "whatsapp", "jarvis", "Bitwarden", "powershell", "KeePass"],
)
def test_janelas_excluidas(programa):
    assert not elegivel(Window(programa + ".exe", "Teste", 9))


def test_admite_aplicativo_fora_da_lista_antiga(pc):
    pc.motor.alvo = Alvo(Window("blender.exe", "Cena", 32), 45)
    assert pc.desktop_read("Blender").startswith(AVISO)
    assert pc.controle.estado()["app"] == "blender"
    assert not pc.controle.estado()["ao_vivo"]


def iniciar(pc):
    pc.disponivel(True)
    assert "autorizada" in pc.desktop_read("notepad", ao_vivo=True)
    assert "imagens ao vivo" in pc.confirmar.call_args.args[1]
    assert pc.controle.estado()["ao_vivo"]


def test_ao_vivo_precisa_voz_e_consentimento(pc):
    assert "Conecte a voz" in pc.desktop_read("Notepad", ao_vivo=True)
    pc.confirmar.assert_not_called()
    pc.disponivel(True)
    abrir(pc)
    pc.confirmar.return_value = False
    assert "recusada" in pc.desktop_read("Notepad", ao_vivo=True)
    assert not pc.controle.estado()["ativo"]
    pc.motor.quadro.assert_not_called()


def test_desconectar_invalida_sessao_sem_retomada(pc):
    iniciar(pc)
    sessao = pc.controle.sessao
    pc.disponivel(False)
    pc.disponivel(True)
    assert not pc.controle.estado()["ativo"]
    assert not pc._transmitindo(sessao)


@pytest.mark.parametrize("motivo", ["parar", "permissao", "desconectar", "erro", "foco"])
def test_interromper_quadro_antes_do_envio(pc, motivo):
    iniciar(pc)
    enviados = []

    def capturar(alvo):
        if motivo == "parar":
            pc.desktop_stop()
        elif motivo == "permissao":
            pc.permitido.return_value = False
        elif motivo == "desconectar":
            pc.disponivel(False)
        elif motivo == "foco":
            pc.motor.foco = False
        else:
            raise RuntimeError("falha")
        return b"img"

    async def executar():
        pc.motor.quadro.side_effect = capturar
        tarefa = asyncio.create_task(pc.transmitir(enviados.append))
        for _ in range(50):
            await asyncio.sleep(0.02)
            if not pc.controle.estado()["ativo"]:
                break
        tarefa.cancel()
        await asyncio.gather(tarefa, return_exceptions=True)

    asyncio.run(executar())
    assert not enviados
    assert not pc.controle.estado()["ativo"]


def test_um_consentimento_e_sem_repetir_quadro_estatico(pc):
    iniciar(pc)
    enviados = []

    async def enviar(jpeg):
        enviados.append(jpeg)

    async def executar():
        tarefa = asyncio.create_task(pc.transmitir(enviar))
        try:
            await asyncio.sleep(1.6)
            assert pc.motor.quadro.call_count >= 2
            assert enviados == [b"jpeg"]
            assert pc.controle.estado()["quadros"] == 1
            assert pc.confirmar.call_count == 1
            pc.desktop_stop()
        finally:
            tarefa.cancel()
            await asyncio.gather(tarefa, return_exceptions=True)

    asyncio.run(executar())


def test_uma_acao_por_vez(pc):
    _, botao = abrir(pc)
    with pc.controle.ocupado:
        assert "Aguarde" in pc.desktop_action(botao, "clicar")
        pc.desktop_stop()
    assert not pc.motor.acoes
