"""Ações de desktop e ciclo de vida do navegador, sem usar a conta do usuário."""

from __future__ import annotations

import threading
import unittest
from unittest.mock import patch

from jarvis.os_integration import windows
from jarvis.tools import net_guard, permissoes
from jarvis.tools.app_tools import AppTools
from jarvis.tools.browser_tools import ErroNavegador, ExecutorEmThread
from jarvis.tools.whatsapp_tools import WhatsAppTools


class TestDesktop(unittest.TestCase):
    def test_foco_respeita_permissoes_e_desambigua(self):
        self.assertFalse(permissoes.permitido("focus_app", {}))
        self.assertTrue(permissoes.permitido("focus_app", {"apps": True}))
        apps = AppTools()
        abertas = [
            windows.Window("excel.exe", "Vendas - Excel", 1),
            windows.Window("excel.exe", "Compras - Excel", 2),
        ]
        with (
            patch.object(windows, "IS_WINDOWS", True),
            patch.object(apps, "_windows", return_value=abertas),
            patch.object(windows, "focus_window", return_value=True) as focar,
        ):
            self.assertIn("Qual janela", apps.focus_app("Microsoft Excel"))
            self.assertEqual(apps.focus_app("whatsapp"), net_guard.MSG_USE_WHATSAPP)
            focar.assert_not_called()
            self.assertIn("primeiro plano", apps.focus_app("vendas"))
            focar.assert_called_once_with(1)

    def test_apelido_do_programa(self):
        with (
            patch.object(windows, "IS_WINDOWS", True),
            patch.object(windows, "open_with_shell") as abrir,
        ):
            AppTools().open_app("Bloco de Notas")
            AppTools().open_app("Google Chrome")
            self.assertEqual([c.args[0] for c in abrir.call_args_list], ["notepad.exe", "chrome"])

    def test_painel_e_voz_compartilham_sessao(self):
        self.assertIs(WhatsAppTools()._executor, WhatsAppTools()._executor)

    def test_processa_eventos_sem_segundo_comando_e_recupera_janela(self):
        processou = threading.Event()
        liberar = threading.Event()
        fechou = threading.Event()

        class Janela:
            def processar_eventos(self):
                processou.set()
                liberar.wait(2)
                raise RuntimeError("janela fechada pelo usuário")

            def fechar(self):
                fechou.set()

        executor = ExecutorEmThread(Janela)
        try:
            primeira = executor.executar(lambda s: s, 2)
            self.assertTrue(processou.wait(2))
            liberar.set()
            self.assertTrue(fechou.wait(2))
            self.assertIsNot(executor.executar(lambda s: s, 2), primeira)
        finally:
            liberar.set()
            executor.fechar()

    def test_pedido_expirado_na_fila_nao_executa(self):
        ocupado = threading.Event()
        liberar = threading.Event()
        atrasado = threading.Event()

        class Janela:
            def processar_eventos(self):
                ocupado.set()
                liberar.wait(2)

            def fechar(self):
                pass

        executor = ExecutorEmThread(Janela)
        try:
            executor.executar(lambda s: None, 2)
            self.assertTrue(ocupado.wait(2))
            with self.assertRaises(ErroNavegador):
                executor.executar(lambda s: atrasado.set(), 0.02)
            liberar.set()
            executor.executar(lambda s: None, 2)
            self.assertFalse(atrasado.is_set())
        finally:
            liberar.set()
            executor.fechar()
