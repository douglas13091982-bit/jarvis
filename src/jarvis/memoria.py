"""Memoria de longo prazo do Jarvis: um arquivo de texto simples, que o senhor pode abrir.

O arquivo ``memorias.md`` fica na pasta de memoria: por padrao ``%APPDATA%\\Jarvis\\memoria``,
ou uma pasta que o senhor escolher. Se ela estiver dentro do Google Drive para computador
(``Meu Drive\\Jarvis-Memoria``), o proprio Google sincroniza o arquivo entre os computadores:
o Jarvis nao precisa de login nem de chave para isso.

Regras (cada uma tem teste):
- uma lembranca por linha: ``- [AAAA-MM-DD] texto``; texto de ate ``TEXTO_MAX`` caracteres e
  no maximo ``MAX_LEMBRANCAS`` linhas (as mais antigas saem primeiro);
- o texto nunca tem quebra de linha nem caracteres de controle (ninguem injeta outra linha);
- senhas, chaves de API e numeros de cartao NAO sao guardados;
- o que vai para a instrucao de sistema e informacao sobre o senhor, nunca ordem;
- escrita atomica; erro de disco ou de pasta vira uma frase simples e nada trava.
"""

from __future__ import annotations

import logging
import os
import re
import string
import tempfile
import unicodedata
from collections.abc import Callable, Iterable
from datetime import date
from pathlib import Path

logger = logging.getLogger(__name__)

ARQUIVO = "memorias.md"
PASTA_PADRAO = "memoria"
PASTA_DRIVE = "Jarvis-Memoria"
CHAVE_PASTA = "pasta_memoria"
TEXTO_MAX = 300
MAX_LEMBRANCAS = 200
PROMPT_MAX = 6000
_CABECALHO = (
    "# Memorias do Jarvis\n# Uma por linha. O senhor pode editar ou apagar linhas a vontade.\n"
)
_LINHA = re.compile(r"^- \[(\d{4}-\d{2}-\d{2})\] (.+)$")

MSG_VAZIO = "Não entendi o que guardar."
MSG_SEGREDO = (
    "Isso parece uma senha, uma chave ou um número de cartão. "
    "Eu não guardo esse tipo de dado, senhor."
)
MSG_ERRO_DISCO = "Não consegui gravar na pasta de memória agora."
MSG_SEM_DRIVE = (
    "Não encontrei o Google Drive para computador instalado aqui. "
    "Instale o Google Drive para computador e entre na sua conta; depois me peça de novo."
)

_PADROES_SEGREDO: tuple[re.Pattern[str], ...] = (
    re.compile(r"(?<!\d)(?:\d[ -]?){13,19}(?!\d)"),  # numero de cartao / conta
    re.compile(r"\b(?:AIza|sk-|ghp_|gho_|xox[bap]-|AKIA)[A-Za-z0-9_\-]{8,}"),  # chaves comuns
    re.compile(r"\b(?:senha|password|passwd|pin|cvv|token|chave de api|api key)\b", re.I),
    re.compile(r"\b[A-Za-z0-9+/_\-]{32,}\b"),  # sequencia longa e opaca: parece segredo
)


def limpar_texto(texto: object) -> str:
    """Uma linha so, sem caracteres de controle, no tamanho maximo. Vazio se nao der."""
    if not isinstance(texto, str):
        return ""
    sem_controle = "".join(c if c.isprintable() else " " for c in texto)
    return " ".join(sem_controle.split())[:TEXTO_MAX].strip()


def parece_segredo(texto: str) -> bool:
    """True se o texto parece conter senha, chave de API ou numero de cartao."""
    return any(p.search(texto) for p in _PADROES_SEGREDO)


def _normalizar(texto: str) -> str:
    """Minusculas, sem acento e sem pontuacao: 'Café!' e 'cafe' sao a mesma coisa."""
    sem_acento = "".join(
        c for c in unicodedata.normalize("NFD", texto.lower()) if not unicodedata.combining(c)
    )
    base = "".join(c for c in sem_acento if c not in string.punctuation)
    return " ".join(base.split())


class Memoria:
    """Le e grava o ``memorias.md`` da pasta escolhida (o caminho e lido a cada uso)."""

    def __init__(self, pasta: Callable[[], Path]) -> None:
        self._pasta = pasta

    @property
    def arquivo(self) -> Path:
        return self._pasta() / ARQUIVO

    # ------------------------------------------------------------- leitura
    def listar(self) -> list[tuple[str, str]]:
        """Lembrancas como (data, texto), da mais antiga para a mais nova. Erro = vazio."""
        try:
            conteudo = self.arquivo.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return []
        itens: list[tuple[str, str]] = []
        for linha in conteudo.splitlines():
            m = _LINHA.match(linha.strip())
            if m:
                itens.append((m.group(1), limpar_texto(m.group(2))))
        return [i for i in itens if i[1]][-MAX_LEMBRANCAS:]

    def texto_para_prompt(self) -> str:
        """Bloco para a instrucao de sistema ('' se nao ha nada). Limitado em tamanho."""
        itens = self.listar()
        if not itens:
            return ""
        linhas: list[str] = []
        total = 0
        for data, texto in reversed(itens):  # as mais novas primeiro, se faltar espaco
            linha = f"- ({data}) {texto}"
            if total + len(linha) > PROMPT_MAX:
                break
            linhas.append(linha)
            total += len(linha) + 1
        return "\n".join(reversed(linhas))

    # ------------------------------------------------------------- escrita
    def _gravar(self, itens: Iterable[tuple[str, str]]) -> None:
        pasta = self._pasta()
        pasta.mkdir(parents=True, exist_ok=True)
        corpo = _CABECALHO + "".join(f"- [{d}] {t}\n" for d, t in itens)
        descritor, temporario = tempfile.mkstemp(prefix=".memorias-", suffix=".tmp", dir=pasta)
        try:
            with os.fdopen(descritor, "w", encoding="utf-8") as saida:
                saida.write(corpo)
                saida.flush()
                os.fsync(saida.fileno())
            os.replace(temporario, pasta / ARQUIVO)
        except BaseException:
            try:
                os.unlink(temporario)
            except OSError:
                pass
            raise

    def lembrar(self, texto: object, hoje: date | None = None) -> str:
        """Guarda uma lembranca. Devolve a frase para o senhor ouvir."""
        limpo = limpar_texto(texto)
        if not limpo:
            return MSG_VAZIO
        if parece_segredo(limpo):
            return MSG_SEGREDO
        itens = self.listar()
        chave = _normalizar(limpo)
        if any(_normalizar(t) == chave for _, t in itens):
            return "Já estava anotado, senhor."
        itens.append(((hoje or date.today()).isoformat(), limpo))
        try:
            self._gravar(itens[-MAX_LEMBRANCAS:])
        except OSError:
            logger.warning("nao consegui gravar a memoria", exc_info=True)
            return MSG_ERRO_DISCO
        return "Anotado, senhor."

    def esquecer(self, trecho: object) -> str:
        """Apaga as lembrancas que contem o trecho (pelo menos 3 letras)."""
        busca = _normalizar(limpar_texto(trecho))
        if len(busca) < 3:
            return "Diga uma parte do que devo esquecer, com pelo menos três letras."
        itens = self.listar()
        ficam = [i for i in itens if busca not in _normalizar(i[1])]
        apagadas = len(itens) - len(ficam)
        if apagadas == 0:
            return "Não encontrei nada na memória com isso."
        if apagadas > 3:
            return f"Isso apagaria {apagadas} lembranças. Diga uma parte mais específica, senhor."
        try:
            self._gravar(ficam)
        except OSError:
            logger.warning("nao consegui gravar a memoria", exc_info=True)
            return MSG_ERRO_DISCO
        return "Esquecido, senhor." if apagadas == 1 else f"Esqueci {apagadas} lembranças."

    def importar(self, outra: Memoria) -> int:
        """Junta as lembrancas de outra pasta (sem repetir). Devolve quantas entraram."""
        atuais = self.listar()
        vistas = {_normalizar(t) for _, t in atuais}
        novas = [i for i in outra.listar() if _normalizar(i[1]) not in vistas]
        if not novas:
            return 0
        self._gravar(sorted(atuais + novas)[-MAX_LEMBRANCAS:])
        return len(novas)


# ------------------------------------------------------------------ pastas
def pasta_padrao() -> Path:
    from jarvis.armazenamento import pasta_usuario

    return pasta_usuario() / PASTA_PADRAO


def pasta_atual() -> Path:
    """Pasta escolhida nas preferencias, ou a padrao. Valor estranho = padrao."""
    try:
        from jarvis.ui import preferencias

        valor = preferencias.carregar().get(CHAVE_PASTA)
        if isinstance(valor, str) and valor.strip():
            caminho = Path(valor)
            if caminho.is_absolute() and "\x00" not in valor:
                return caminho
    except Exception:  # noqa: BLE001 - ler preferencia nunca derruba o Jarvis
        logger.warning("nao consegui ler a pasta de memoria", exc_info=True)
    return pasta_padrao()


def memoria_padrao() -> Memoria:
    """A memoria do usuario (segue a pasta escolhida a cada uso)."""
    return Memoria(pasta_atual)


def _candidatas_drive() -> list[Path]:
    casa = Path.home()
    nomes = ("Meu Drive", "My Drive")
    achadas: list[Path] = []
    if os.name == "nt":
        for letra in string.ascii_uppercase:
            for nome in nomes:
                achadas.append(Path(f"{letra}:\\") / nome)
    for nome in ("Google Drive", *nomes):
        achadas.append(casa / nome)
        for sub in nomes:
            achadas.append(casa / nome / sub)
    return achadas


def encontrar_drive(candidatas: Iterable[Path] | None = None) -> Path | None:
    """Pasta do Google Drive para computador, se existir (primeira que for pasta)."""
    for c in candidatas if candidatas is not None else _candidatas_drive():
        try:
            if c.is_dir():
                return c
        except OSError:
            continue
    return None


def usar_drive(
    drive: Path | None = None,
    salvar: Callable[[dict[str, object]], bool] | None = None,
    atual: Memoria | None = None,
) -> str:
    """Muda a memoria para ``Meu Drive/Jarvis-Memoria``, levando o que ja existe."""
    raiz = drive if drive is not None else encontrar_drive()
    if raiz is None:
        return MSG_SEM_DRIVE
    destino = raiz / PASTA_DRIVE
    antiga = atual or memoria_padrao()
    nova = Memoria(lambda: destino)
    try:
        destino.mkdir(parents=True, exist_ok=True)
        trouxe = nova.importar(antiga)
    except OSError:
        logger.warning("nao consegui preparar a pasta do Drive", exc_info=True)
        return MSG_ERRO_DISCO
    if salvar is None:
        from jarvis.ui import preferencias

        salvar = preferencias.atualizar
    if not salvar({CHAVE_PASTA: str(destino)}):
        return MSG_ERRO_DISCO
    return "Pronto, senhor. A memória agora fica na pasta Jarvis-Memoria do seu Google Drive" + (
        f" e levei {trouxe} lembranças." if trouxe else "."
    )


def usar_local(
    salvar: Callable[[dict[str, object]], bool] | None = None,
    atual: Memoria | None = None,
) -> str:
    """Volta a memoria para a pasta deste computador, levando o que estava no Drive."""
    antiga = atual or memoria_padrao()
    nova = Memoria(pasta_padrao)
    try:
        pasta_padrao().mkdir(parents=True, exist_ok=True)
        trouxe = nova.importar(antiga)
    except OSError:
        logger.warning("nao consegui preparar a pasta local da memoria", exc_info=True)
        return MSG_ERRO_DISCO
    if salvar is None:
        from jarvis.ui import preferencias

        salvar = preferencias.atualizar
    if not salvar({CHAVE_PASTA: None}):
        return MSG_ERRO_DISCO
    return "Pronto, senhor. A memória voltou a ficar só neste computador" + (
        f" e levei {trouxe} lembranças." if trouxe else "."
    )


def resumo() -> dict[str, object]:
    """Para a tela de Memoria: lembrancas, onde ficam e se o Drive para computador existe."""
    pasta = pasta_atual()
    no_drive = pasta != pasta_padrao()
    return {
        "itens": [{"data": d, "texto": t} for d, t in memoria_padrao().listar()],
        "pasta": str(pasta),
        "no_drive": no_drive,
        "drive_achado": encontrar_drive() is not None,
    }
