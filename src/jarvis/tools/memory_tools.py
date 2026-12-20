"""Ferramentas de memoria: lembrar, esquecer, listar e guardar no Google Drive.

Nao dependem de permissao (so mexem no ``memorias.md`` do proprio Jarvis); mudar a pasta para o
Drive abre a janela Sim/Nao.
"""

from __future__ import annotations

from collections.abc import Callable

from jarvis import memoria


class MemoryTools:
    """A memoria de longo prazo do Jarvis."""

    TOOL_NAMES: tuple[str, ...] = (
        "remember",
        "forget",
        "list_memories",
        "use_drive_for_memory",
    )

    def __init__(
        self,
        mem: memoria.Memoria | None = None,
        confirm: Callable[[str, str], bool] | None = None,
    ) -> None:
        self._mem = mem or memoria.memoria_padrao()
        self._confirm = confirm
        self._usar_drive = memoria.usar_drive

    def remember(self, fact: str) -> str:
        """Guarda para sempre um fato duradouro sobre o senhor (gosto, familia, projeto, rotina).

        Use quando o senhor pedir "lembra que..." ou contar algo pessoal que vale lembrar depois.
        Nunca guarde senhas, chaves ou cartoes.

        Args:
            fact: o fato, em uma frase curta (ex.: "A esposa se chama Ana").
        """
        return self._mem.lembrar(fact)

    def forget(self, text: str) -> str:
        """Apaga da memoria o que contem este trecho (so quando o senhor pedir para esquecer).

        Args:
            text: parte da lembranca a esquecer, com pelo menos 3 letras.
        """
        return self._mem.esquecer(text)

    def list_memories(self) -> str:
        """Lista o que o Jarvis guardou na memoria (use quando perguntarem o que ele lembra)."""
        itens = self._mem.listar()
        if not itens:
            return "A memória está vazia, senhor."
        recentes = itens[-15:]
        corpo = "; ".join(t for _, t in recentes)
        extra = f" (e mais {len(itens) - len(recentes)} antigas)" if len(itens) > 15 else ""
        return f"Tenho {len(itens)} lembranças. As mais recentes: {corpo}{extra}."

    def use_drive_for_memory(self) -> str:
        """Passa a guardar a memoria numa pasta do Google Drive (Jarvis-Memoria), com a copia
        sincronizada entre computadores. Exige o Google Drive para computador instalado.
        """
        raiz = memoria.encontrar_drive()
        if raiz is None:
            return memoria.MSG_SEM_DRIVE
        if self._confirm is None or not self._confirm(
            "Jarvis - memória no Google Drive",
            f"Guardar a memória do Jarvis em:\n{raiz / memoria.PASTA_DRIVE}\n\nPosso continuar?",
        ):
            return "Certo, não mudei nada, senhor."
        return self._usar_drive(raiz)
