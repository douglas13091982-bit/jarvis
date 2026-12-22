import test from 'node:test'
import assert from 'node:assert/strict'
import { findApp } from '../electron/apps.ts'
import { sensitive, translate } from '../electron/operator.ts'
const apps = [
  { Name: 'Bloco de Notas', AppID: 'notepad' },
  { Name: 'Windows PowerShell', AppID: 'powershell' },
  { Name: 'Prompt de Comando', AppID: 'cmd.exe' },
  { Name: 'Excel', AppID: 'excel' },
]
test('abre por nome e recusa terminais', () => {
  assert.equal(findApp(apps, 'bloco de notas').AppID, 'notepad')
  assert.equal(findApp(apps, 'notepad').AppID, 'notepad')
  assert.equal(findApp(apps, 'Excel').AppID, 'excel')
  for (const n of ['powershell', 'prompt de comando', 'inexistente'])
    assert.throws(() => findApp(apps, n))
})
test('confirma só o que envia, apaga, compra ou paga', () => {
  assert.equal(sensitive('click', { intent: 'Enviar o e-mail' }), true)
  assert.equal(sensitive('click', { intent: 'Excluir o arquivo' }), true)
  assert.equal(sensitive('press_key', { key: 'enter' }), true)
  assert.equal(sensitive('click', { intent: 'Abrir o menu Arquivo' }), false)
  assert.equal(sensitive('type', { intent: 'Escrever o texto para enviar depois' }), false)
  assert.equal(sensitive('hotkey', { intent: 'Copiar o texto' }), false)
})
test('copiar e colar são atalhos aceitos', () => {
  for (const k of ['c', 'v', 'x']) assert.equal(translate('hotkey', { keys: ['ctrl', k] })[0], 'hotkey')
  assert.throws(() => translate('hotkey', { keys: ['ctrl', 'w'] }))
})
