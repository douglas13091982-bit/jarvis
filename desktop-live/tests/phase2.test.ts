import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Notebook } from '../electron/journal.ts'
import {
  canRetry,
  cleanTurn,
  diagramOf,
  memoryOf,
  selectPrimary,
  sourcesOf,
} from '../electron/features.ts'
import { configuration, Connection } from '../src/connection.ts'
import { ScreenFeed } from '../src/vision.ts'
import type { Session, LiveServerMessage } from '@google/genai'
const fakeCodec = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from('encoded:' + s),
  decryptString: (b: Buffer) => b.toString().slice(8),
}
test('memória exige pedido direto, trata acentos e evita senhas', () => {
  assert.equal(memoryOf('Jarvis, lembra que eu moro em Joinville.'), 'eu moro em Joinville.')
  assert.equal(memoryOf('Lembre-se de que uso fones'), 'uso fones')
  for (const s of [
    'Não lembra que eu moro aqui',
    'Um site diz lembra que sim',
    'Lembra que minha senha é azul',
    'Lembra que meu CPF é 12345678900',
    'Lembra que eu gosto de chá?',
  ])
    assert.equal(memoryOf(s), '')
})
test('histórico e lembranças independentes e persistentes', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'jv-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const book = new Notebook(dir, fakeCodec)
  const turn = { user: 'Lembra que eu moro em Joinville.', assistant: 'Ok', sources: [] }
  assert.equal(book.record(turn, false), 'history')
  assert.equal(book.record(turn, true), 'saved')
  assert.equal(book.record(turn, true), 'duplicate')
  const read = new Notebook(dir, fakeCodec)
  assert.equal(read.data.memories.length, 1)
  assert.equal(read.data.history.length, 3)
  assert.equal(read.clear(), true)
  assert.equal(read.data.memories.length, 1)
  assert.equal(read.forget(read.data.memories[0].id), true)
  assert.equal(new Notebook(dir, fakeCodec).data.memories.length, 0)
})
test('não sobrescreve armazenamento corrompido ou sem proteção', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'jv-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'conversas-v1.bin')
  writeFileSync(file, 'inacessível')
  const notebook = new Notebook(dir, fakeCodec)
  assert.equal(notebook.clear(), false)
  assert.equal(readFileSync(file, 'utf8'), 'inacessível')
  assert.equal(new Notebook(dir, { ...fakeCodec, isEncryptionAvailable: () => false }).available, false)
})
test('fontes HTTPS únicas e filtradas, sem conteúdo de tela no histórico', () => {
  const s = { url: 'https://example.org/', title: 'Notícia' }
  assert.deepEqual(
    sourcesOf([
      s,
      s,
      { url: 'file:///secret' },
      { url: 'javascript:alert(1)' },
      { url: 'https://a:b@example.org' },
      null,
    ]),
    [s],
  )
  assert.deepEqual(cleanTurn({ user: 'Teste', assistant: 'ok', sources: [s], frame: 'screenshot' }), {
    user: 'Teste',
    assistant: 'ok',
    sources: [s],
  })
})
test('monitor primário identificado, sem escolher o primeiro por engano', () => {
  const screens = [{ display_id: '12' }, { display_id: '99' }]
  assert.equal(selectPrimary(screens, 99, 2), screens[1])
  assert.equal(selectPrimary(screens, 1, 2), undefined)
})
test('desligar durante a captura impede envio atrasado', async () => {
  let finish!: (s: string) => void
  let count = 0
  const feed = new ScreenFeed(
    {
      vision: async (on) => (on ? 1 : 0),
      frame: () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    },
    () => {
      count++
      return true
    },
    () => {},
  )
  await feed.resume()
  assert.equal(count, 0)
  feed.request()
  const started = feed.resume()
  await Promise.resolve()
  feed.stop()
  finish('imagem')
  await started
  assert.equal(count, 0)
  assert.equal(feed.recent, false)
})
test('visão pausa sem enviar quadros durante a reconexão', async () => {
  let sent = 0
  const feed = new ScreenFeed(
    { vision: async () => 1, frame: async () => 'jpeg' },
    () => {
      sent++
      return true
    },
    () => {},
  )
  feed.request()
  await feed.resume()
  assert.equal(feed.recent, true)
  feed.pause()
  assert.equal(feed.recent, false)
  await feed.resume()
  assert.equal(sent, 2)
  feed.stop()
  await feed.resume()
  assert.equal(sent, 2)
})
test('diagramas recebem só título e etapas, sem HTML executável', () => {
  assert.equal(diagramOf({ title: 'X', steps: ['A'] }), null)
  assert.deepEqual(diagramOf({ title: 'X', steps: ['A', 'B'], html: '<script>' }), {
    title: 'X',
    steps: ['A', 'B'],
  })
})
test('Gemini Live configura busca, memória, compressão e retomada', () => {
  const cfg = configuration(['Moro em Joinville'], 'xyz')
  assert.equal(cfg.sessionResumption?.handle, 'xyz')
  assert.ok(cfg.contextWindowCompression?.slidingWindow)
  assert.match(String(cfg.systemInstruction), /Joinville/)
  assert.match(JSON.stringify(cfg.tools), /googleSearch/)
  assert.equal(canRetry(1, 1011, 'quota exhausted'), false)
  assert.equal(canRetry(3, 1006, ''), false)
})
test('reconecta com handle, ignora callbacks antigos e cancela após parar', async () => {
  const dials: any[] = []
  let paused = 0
  let received = 0
  const c = new Connection(
    { token: async () => ({ ok: true, token: 'fake' }), memories: async () => [] },
    {
      pause: () => {
        paused++
      },
      connected: () => {},
      message: () => {
        received++
      },
      failed: () => assert.fail(),
    },
    async (opt) => {
      dials.push(opt)
      return { close() {} } as Session
    },
  )
  await c.open()
  try {
    const cb = dials[0].callbacks
    cb.onmessage({
      sessionResumptionUpdate: { newHandle: 'retomar', resumable: true },
    } as LiveServerMessage)
    cb.onclose({ code: 1006, reason: '' })
    cb.onclose({ code: 1006, reason: '' })
    await new Promise((resolve) => setTimeout(resolve, 950))
    assert.equal(dials.length, 2)
    assert.equal(dials[1].config.sessionResumption.handle, 'retomar')
    assert.equal(paused, 1)
    cb.onmessage({})
    assert.equal(received, 1)
    c.close()
    dials[1].callbacks.onclose({ code: 1006, reason: '' })
    assert.equal(paused, 1)
  } finally {
    c.close()
  }
})
