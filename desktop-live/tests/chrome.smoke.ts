import { WebActions, ChromeProfile } from '../electron/browser.ts'
import { chromium } from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
const profile = mkdtempSync(path.join(tmpdir(), 'jarvis-chrome-'))
const chrome = new ChromeProfile(profile)
const local =
  process.platform === 'linux'
    ? await chromium.launch({
        executablePath: '/tmp/chromium',
        args: ['--no-sandbox', '--disable-gpu'],
      })
    : null
const web = new WebActions()
try {
  const p = local ? await local.newPage() : await chrome.open()
  await p.route('**/*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<a href="#form">Abrir formulário</a><input aria-label="Nome"><input type="password" aria-label="Senha"><button>Enviar</button><div id="form">Teste</div>',
    }),
  )
  let decisions = 0
  const w = {
    signal: new AbortController().signal,
    approve: async () => {
      decisions++
    },
    step: () => {},
  }
  const read = await web.run(p, { acao: 'abrir', url: 'https://example.org/' }, w)
  const controls = read.elementos as { numero: number; nome: string }[]
  assert.equal(controls.length, 3)
  assert.ok(!controls.some((c) => c.nome === 'Senha'))
  const second = await web.run(p, { acao: 'clicar', numero: controls[0].numero }, w)
  assert.equal(new URL(p.url()).hash, '#form')
  console.log('Chrome OK - perfil temporário, leitura e clique em link local')
  await assert.rejects(web.run(p, { acao: 'clicar', numero: controls[0].numero }, w))
  const field = (second.elementos as typeof controls).find((c) => c.nome === 'Nome')!
  const third = await web.run(
    p,
    { acao: 'escrever', numero: field.numero, texto: 'Teste do Jarvis' },
    w,
  )
  assert.equal(await p.getByLabel('Nome').inputValue(), 'Teste do Jarvis')
  assert.equal(decisions, 2)
  await assert.rejects(
    web.run(
      p,
      { acao: 'clicar', numero: (third.elementos as typeof controls)[2].numero },
      {
        ...w,
        approve: async () => {
          await p.locator('button').evaluate((b) => (b.textContent = 'Outro'))
        },
      },
    ),
  )
  console.log('Chrome OK - escrita, recusa de destino alterado e senha excluída da lista')
} finally {
  web.reset()
  await local?.close()
  await chrome.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 })
}
