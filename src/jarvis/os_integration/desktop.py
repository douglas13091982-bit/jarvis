"""Controles nativos por UI Automation. Tudo é carregado sob demanda no Windows."""

from __future__ import annotations

import ctypes
import re
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from jarvis.os_integration import windows


class Recusado(Exception):
    """Resposta curta e segura para o usuário."""


@dataclass(frozen=True)
class Alvo:
    janela: windows.Window
    pid: int


@dataclass(frozen=True)
class Controle:
    identidade: tuple[int, ...]
    tipo: str
    nome: str
    codigo: str
    nativo: Any = field(default=None, compare=False, repr=False)


@lru_cache(maxsize=1)
def _uia() -> Any:
    import clr
    from System.Runtime.InteropServices import RuntimeEnvironment

    pasta = Path(RuntimeEnvironment.GetRuntimeDirectory()) / "WPF"
    for nome in ("WindowsBase", "UIAutomationTypes", "UIAutomationClient"):
        dll = pasta / f"{nome}.dll"
        clr.AddReference(str(dll) if dll.exists() else nome)
    from System.Windows import Automation

    return Automation


def _frente() -> int:
    from ctypes import wintypes

    fn = ctypes.windll.user32.GetForegroundWindow
    fn.restype = wintypes.HWND
    return int(fn() or 0)


def _pid(hwnd: int) -> int:
    from ctypes import wintypes

    pid = wintypes.DWORD()
    ctypes.windll.user32.GetWindowThreadProcessId(wintypes.HWND(hwnd), ctypes.byref(pid))
    return pid.value


def _titulo(hwnd: int) -> str:
    from ctypes import wintypes

    buf = ctypes.create_unicode_buffer(2048)
    ctypes.windll.user32.GetWindowTextW(wintypes.HWND(hwnd), buf, len(buf))
    return buf.value.strip()


def _raiz(alvo: Alvo) -> Any:
    uia = _uia()
    from System import IntPtr

    return uia.AutomationElement.FromHandle(IntPtr(alvo.janela.hwnd))


def _sensivel(nome: str) -> bool:
    return bool(
        re.search(
            r"senha|password|passcode|secret|token|credencial|verification code|"
            r"api key|chave de api|c[oó]digo de verifica|\.env\b|cart[aã]o|\bpin\b",
            nome,
            re.I,
        )
    )


TIPOS = {
    "Button",
    "CheckBox",
    "ComboBox",
    "Document",
    "Edit",
    "Hyperlink",
    "ListItem",
    "MenuItem",
    "RadioButton",
    "TabItem",
    "Text",
    "TreeItem",
    "SplitButton",
}


def elegivel(janela: windows.Window) -> bool:
    """Filtro local, inclusive para programas sem apelido cadastrado."""
    from jarvis.tools.app_tools import BROWSERS, is_blocked_name
    from jarvis.tools.net_guard import menciona_whatsapp
    from jarvis.tools.security import PROTECTED_PROCESSES

    processo = janela.process.casefold()
    if (
        not processo.endswith(".exe")
        or processo in PROTECTED_PROCESSES
        or processo in BROWSERS
        or is_blocked_name(processo)
        or not janela.title.strip()
        or _sensivel(janela.title)
        or menciona_whatsapp(processo + " " + janela.title)
    ):
        return False
    return not re.search(
        r"jarvis|terminal|password|passkey|bitwarden|keepass|protonpass|lastpass|dashlane|"
        r"chrome|firefox|webkit|opera\.exe|brave|vivaldi|msedge|iexplore|browser|"
        r"powershell|cmd\.exe|conhost|mstsc|anydesk|teamviewer|rustdesk|"
        r"credential|logon|security|authenticator|consent\.exe|banking|wallet",
        processo,
    )


class DesktopWindows:
    def janelas(self) -> list[Alvo]:
        if not windows.IS_WINDOWS:
            return []
        return [
            Alvo(w, pid) for w in windows.list_windows() if elegivel(w) and (pid := _pid(w.hwnd))
        ]

    def selecionar(self, processos: tuple[str, ...]) -> Alvo:
        if not windows.IS_WINDOWS:
            raise Recusado("O controle de janelas requer o Windows.")
        candidatas = [
            w
            for w in windows.list_windows()
            if elegivel(w)
            and (w.process.lower() in processos if processos else w.hwnd == _frente())
        ]
        if not candidatas:
            raise Recusado("Não encontrei esse programa aberto. Abra antes com open_app.")
        if len(candidatas) > 1:
            candidatas = [w for w in candidatas if w.hwnd == _frente()]
            if len(candidatas) != 1:
                raise Recusado("Há várias janelas. Deixe a desejada em primeiro plano.")
        janela = candidatas[0]
        if _sensivel(janela.title):
            raise Recusado("Não posso usar uma janela com título sensível.")
        pid = _pid(janela.hwnd)
        if not pid:
            raise Recusado("A janela foi fechada.")
        return Alvo(janela, pid)

    def conferir(self, alvo: Alvo, titulo: bool = True) -> None:
        janela = alvo.janela
        if (
            _frente() != janela.hwnd
            or _pid(janela.hwnd) != alvo.pid
            or (titulo and _titulo(janela.hwnd) != janela.title)
        ):
            raise Recusado("A janela mudou ou perdeu o foco. Faça uma nova leitura.")

    def focar(self, alvo: Alvo) -> None:
        if _pid(alvo.janela.hwnd) != alvo.pid:
            raise Recusado("A janela foi fechada.")
        if _frente() != alvo.janela.hwnd:
            windows.focus_window(alvo.janela.hwnd)
        self.conferir(alvo)

    def listar(self, alvo: Alvo, validar: Callable[[], None]) -> list[Controle]:
        self.conferir(alvo)
        uia = _uia()
        walker = uia.TreeWalker.ControlViewWalker
        fila = deque([_raiz(alvo)])
        itens = []
        vistos = 0
        # Não enumerar toda a árvore de uma planilha ou documento extenso.
        while fila and vistos < 320 and len(itens) < 65:
            if vistos % 16 == 0:
                validar()
            pai = fila.popleft()
            filho = walker.GetFirstChild(pai)
            while filho is not None and vistos < 320 and len(itens) < 65:
                vistos += 1
                if vistos % 16 == 0:
                    validar()
                info = filho.Current
                if info.IsPassword:
                    raise Recusado("Há um campo de senha na janela. Controle interrompido.")
                tipo = str(info.ControlType.ProgrammaticName).split(".")[-1]
                if not info.IsOffscreen:
                    if tipo not in ("Document", "Edit", "Text", "DataGrid", "Table"):
                        fila.append(filho)
                    if tipo in TIPOS and info.IsEnabled:
                        nome = " ".join(str(info.Name or "").split())[:100]
                        codigo = str(info.AutomationId or "")[:100]
                        if _sensivel(nome + " " + codigo):
                            raise Recusado("Campo sensível detectado. Controle interrompido.")
                        if nome or tipo in ("Edit", "Document"):
                            itens.append(
                                Controle(tuple(filho.GetRuntimeId()), tipo, nome, codigo, filho)
                            )
                filho = walker.GetNextSibling(filho)
        self.conferir(alvo)
        return itens

    def agir(
        self, alvo: Alvo, item: Controle, acao: str, texto: str, validar: Callable[[], None]
    ) -> str:
        uia = _uia()
        el = item.nativo

        def checar() -> None:
            if (
                el.Current.IsPassword
                or el.Current.IsOffscreen
                or not el.Current.IsEnabled
                or tuple(el.GetRuntimeId()) != item.identidade
                or " ".join(str(el.Current.Name or "").split())[:100] != item.nome
            ):
                raise Recusado("O controle mudou. Faça uma nova leitura.")
            self.conferir(alvo)
            validar()

        checar()
        if acao == "apontar":
            ponto = el.GetClickablePoint()
            checar()
            if not ctypes.windll.user32.SetCursorPos(round(ponto.X), round(ponto.Y)):
                raise Recusado("O Windows não permitiu mover o ponteiro.")
            return "Ponteiro posicionado, sem clique."
        if acao == "escrever":
            return self._escrever(el, texto, checar)
        for padrao, metodo in (
            (uia.InvokePattern, "Invoke"),
            (uia.SelectionItemPattern, "Select"),
            (uia.TogglePattern, "Toggle"),
            (uia.ExpandCollapsePattern, "Expand"),
        ):
            try:
                comando = el.GetCurrentPattern(padrao.Pattern)
            except Exception:
                continue
            checar()
            getattr(comando, metodo)()
            return "Ação solicitada ao Windows. Verifique o resultado na nova leitura."
        raise Recusado("Este controle não aceita clique por acessibilidade.")

    @staticmethod
    def _escrever(el: Any, texto: str, checar: Callable[[], None]) -> str:
        """Preenche só campos vazios. Nunca usa teclado global ou área de transferência."""
        uia = _uia()
        try:
            campo = el.GetCurrentPattern(uia.ValuePattern.Pattern)
        except Exception:
            campo = None
        if campo is not None and not campo.Current.IsReadOnly:
            if campo.Current.Value:
                raise Recusado("O campo já contém texto. Não substituí o conteúdo.")
            checar()
            campo.SetValue(texto)
            atual = str(campo.Current.Value)
        else:
            # O editor do Bloco de Notas moderno usa RichEdit e TextPattern.
            from ctypes import wintypes

            hwnd = wintypes.HWND(el.Current.NativeWindowHandle)
            nome = ctypes.create_unicode_buffer(100)
            user = ctypes.windll.user32
            if not hwnd or not user.GetClassNameW(hwnd, nome, len(nome)):
                raise Recusado("Esse campo não permite digitação segura.")
            if not re.fullmatch(r"edit|richedit\w*", nome.value, re.I):
                raise Recusado("Esse editor não permite digitação segura.")
            conteudo = el.GetCurrentPattern(uia.TextPattern.Pattern)
            if conteudo.DocumentRange.GetText(4).strip("\r\n") or user.GetWindowTextLengthW(hwnd):
                raise Recusado("O editor já contém texto. Não substituí o conteúdo.")
            checar()
            if not user.IsChild(wintypes.HWND(_frente()), hwnd):
                raise Recusado("O editor mudou de janela.")
            # EM_REPLACESEL em controle vazio, preservando a opção Desfazer.
            resultado = ctypes.c_size_t()
            if not user.SendMessageTimeoutW(
                hwnd, 0xC2, 1, ctypes.c_wchar_p(texto), 2, 1500, ctypes.byref(resultado)
            ):
                raise Recusado("Não confirmei a digitação. Confira antes de tentar de novo.")
            atual = str(conteudo.DocumentRange.GetText(len(texto) * 2 + 10))
        if atual.replace("\r\n", "\n").replace("\r", "\n").rstrip("\n") != texto.rstrip("\n"):
            raise Recusado("Não confirmei o texto. Confira o editor e não repita automaticamente.")
        return "Texto conferido no campo. Nada foi salvo ou enviado."

    def verificar_privacidade(self, alvo: Alvo) -> None:
        """Confere o foco e campos de senha sem percorrer a árvore controle a controle."""
        self.conferir(alvo)
        uia = _uia()
        from System import Boolean

        senha = uia.PropertyCondition(uia.AutomationElement.IsPasswordProperty, Boolean(True))
        if _raiz(alvo).FindFirst(uia.TreeScope.Descendants, senha) is not None:
            raise Recusado("Campo de senha detectado. Visão encerrada.")

    def quadro(self, alvo: Alvo) -> bytes:
        self.verificar_privacidade(alvo)
        jpeg = self.imagem(alvo, ao_vivo=True)
        self.verificar_privacidade(alvo)
        return jpeg

    def imagem(self, alvo: Alvo, ao_vivo: bool = False) -> bytes:
        """Cópia da janela específica em memória. Sem captura do monitor como alternativa."""
        from ctypes import wintypes

        import clr

        clr.AddReference("System.Drawing")
        from System.Drawing import Bitmap, Graphics
        from System.Drawing.Imaging import ImageFormat, PixelFormat
        from System.IO import MemoryStream

        self.conferir(alvo)
        hwnd = wintypes.HWND(alvo.janela.hwnd)
        user = ctypes.windll.user32
        area = wintypes.RECT()
        if user.IsIconic(hwnd) or not user.GetWindowRect(hwnd, ctypes.byref(area)):
            raise Recusado("Restaure a janela para analisar a imagem.")
        largura, altura = area.right - area.left, area.bottom - area.top
        if min(largura, altura) < 20 or largura * altura > 10_000_000:
            raise Recusado("Redimensione a janela para analisar a imagem.")
        bmp = Bitmap(largura, altura, PixelFormat.Format24bppRgb)
        try:
            g = Graphics.FromImage(bmp)
            try:
                hdc = g.GetHdc()
                try:
                    if not user.PrintWindow(hwnd, wintypes.HDC(hdc.ToInt64()), 2):
                        raise Recusado("Este programa não forneceu a imagem da janela.")
                finally:
                    g.ReleaseHdc(hdc)
            finally:
                g.Dispose()
            self.conferir(alvo)
            fluxo = MemoryStream()
            try:
                if ao_vivo:
                    escala = min(1.0, 1280 / max(largura, altura))
                    w = max(1, round(largura * escala))
                    h = max(1, round(altura * escala))
                    mini = Bitmap(bmp, w, h)
                    try:
                        mini.Save(fluxo, ImageFormat.Jpeg)
                    finally:
                        mini.Dispose()
                else:
                    bmp.Save(fluxo, ImageFormat.Png)
                if fluxo.Length > 7_000_000:
                    raise Recusado("Imagem grande demais. Diminua o tamanho da janela.")
                return bytes(fluxo.ToArray())
            finally:
                fluxo.Dispose()
        finally:
            bmp.Dispose()
