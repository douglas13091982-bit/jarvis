import { spawn } from 'node:child_process'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { createText } from '../electron/policy.ts'
import { listApps } from '../electron/apps.ts'
if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true')
  throw Error('Apenas para o runner Windows isolado.')
// Menu Iniciar real do Windows: confere a listagem usada para abrir aplicativos.
const apps = await listApps()
assert.ok(apps.length > 5)
console.log('Aplicativos encontrados no Menu Iniciar: ' + apps.length)
const desktop = path.join(process.env.USERPROFILE!, 'Desktop')
await mkdir(desktop, { recursive: true })
const name = await createText(
  desktop,
  'Jarvis-' + randomUUID(),
  'Teste de escrita — Jarvis',
  new AbortController().signal,
)
const file = path.join(desktop, name)
try {
  assert.equal(await readFile(file, 'utf8'), 'Teste de escrita — Jarvis')
  console.log('Arquivo da Área de Trabalho criado e lido.')
  const child = spawn(path.join(process.env.SystemRoot!, 'System32', 'notepad.exe'), [file], { shell: false, stdio: 'ignore' })
  try {
    await new Promise<void>((ok, fail) => {
      child.once('spawn', () => ok())
      child.once('error', fail)
    })
    await delay(1000)
    assert.equal(child.exitCode, null)
    console.log('Bloco de Notas em execução no Windows com arquivo de teste. Nenhum controle do mouse.')
  } finally {
    if (child.exitCode === null) child.kill()
    await delay(500)
  }
} finally {
  await unlink(file)
  console.log('Arquivo temporário excluído.')
}
