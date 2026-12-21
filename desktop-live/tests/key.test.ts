import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { GeminiKeys, cleanKey, requestTicket } from '../electron/gemini.ts'
import { probe } from '../src/probe.ts'
const sample = 'EXAMPLE_FOR_TESTS_920294'
const other = 'DUMMY_EXAMPLE_KEY_826590'
const fake = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from(s).reverse(),
  decryptString: (v: Buffer) => Buffer.from(v).reverse().toString(),
}
test('campo aceita só a chave ou uma linha do .env e rejeita valores incorretos', () => {
  assert.equal(cleanKey('  ' + sample + '  '), sample)
  assert.equal(cleanKey('GEMINI_API_KEY = "' + sample + '" # teste'), sample)
  assert.equal(cleanKey('GEMINI_API_KEY=cole_a_sua_chave_aqui'), '')
  assert.equal(cleanKey('dois valores diferentes'), '')
  assert.equal(cleanKey('https://example.org/api'), '')
})
test('salvamento protegido, prioridade sobre variável e arquivo, remoção sem alterar .env', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'jarvis-keys-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = path.join(dir, '.env')
  writeFileSync(env, 'GEMINI_API_KEY=' + sample)
  const keys = new GeminiKeys(dir, fake, () => other)
  assert.equal(keys.current(), other)
  assert.equal(keys.finish(keys.stage(sample), true), true)
  assert.equal(keys.current(), sample)
  assert.ok(!JSON.stringify(keys.status()).includes(sample))
  assert.ok(!readFileSync(path.join(dir, 'gemini-v1.bin')).includes(sample))
  const reload = new GeminiKeys(dir, fake, () => other)
  assert.equal(reload.current(), sample)
  assert.equal(reload.finish(reload.stage(other), false), false)
  assert.equal(reload.current(), sample)
  reload.remove()
  assert.equal(reload.current(), other)
  assert.equal(new GeminiKeys(dir, fake, () => '').current(), sample)
  assert.equal(readFileSync(env, 'utf8'), 'GEMINI_API_KEY=' + sample)
})
test('sem proteção do Windows ou com teste vencido não grava', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'jarvis-keys-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const keys = new GeminiKeys(dir, { ...fake, isEncryptionAvailable: () => false }, () => '')
  const token = keys.stage(sample)
  keys.discard()
  assert.equal(keys.finish(token, true), false)
  assert.equal(keys.finish(keys.stage(other), true), false)
  assert.equal(keys.status().saved, false)
})
test('falhas do Google sem vazar chave, mensagem crua ou credenciais', async () => {
  const signal = new AbortController().signal
  for (const [code, msg, re] of [
    [400, 'API key not valid', /recusada/],
    [403, 'unrestricted', /antiga/],
    [429, 'quota', /Limite/],
    [403, 'prepayment credits', /créditos/],
    [404, 'NOT_FOUND', /modelo|Gemini 4 Live/],
  ] as const) {
    const r = await requestTicket(sample, signal, async () =>
      Response.json({ error: { message: msg + ' ' + sample } }, { status: code }),
    )
    assert.ok(!r.ok)
    assert.match(r.message, re)
    assert.ok(!r.message.includes(sample))
  }
})
test('só salva após o Live conectar e encerra a sessão de teste', async () => {
  const steps: string[] = []
  const api = {
    beginKey: async () => ({ ok: true as const, token: 'auth_tokens/test', id: 'attempt' }),
    finishKey: async (id: string, save: boolean) => {
      steps.push(id + save)
      return true
    },
  }
  const result = await probe(api, sample, 'Kore', async (token, voice) => {
    assert.equal(token, 'auth_tokens/test')
    assert.equal(voice, 'Kore')
    steps.push('connected')
    return { close: () => steps.push('closed') }
  })
  assert.ok(result.ok)
  assert.deepEqual(steps, ['connected', 'closed', 'attempttrue'])
  const failure = await probe(api, other, 'Kore', async (_k, _v, closed) => {
    closed(1011, 'Prepayment credits depleted')
    throw Error(other)
  })
  assert.ok(!failure.ok)
  assert.match(failure.message, /créditos/)
  assert.equal(steps.at(-1), 'attemptfalse')
})
test('falha ao gerar token não abre sessão nem altera a chave', async () => {
  const api = {
    beginKey: async () => ({ ok: false as const, message: 'Sem acesso' }),
    finishKey: async () => assert.fail(),
  }
  assert.equal((await probe(api, sample, 'Puck', async () => assert.fail())).ok, false)
})
