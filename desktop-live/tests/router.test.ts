import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { Router, Chat, base, publicError } from '../electron/router.ts'
const codec = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => Buffer.from(value).reverse(),
  decryptString: (data: Buffer) => Buffer.from(data).reverse().toString(),
}
const ok = () => true
const secret = 'dummy-router-test'
const answer = (content: string) => Response.json({ choices: [{ message: { content } }] })
function setup(t: import('node:test').TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), 'voice-router-test-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  return { dir, r: new Router(dir, codec) }
}
test('lista do 9Router usa somente o servidor local, sem encaminhar credenciais por redirecionamento', async (t) => {
  const { r } = setup(t)
  const ret = await r.manage('list', '', '', ok, async (url, opts) => {
    assert.equal(url, 'http://127.0.0.1:20128/v1/models')
    assert.equal(opts?.redirect, 'error')
    assert.equal(new Headers(opts?.headers).has('Authorization'), false)
    return Response.json({ data: [{ id: 'Jarvis' }, null, { id: 'x\r\n' }, { id: 'outro' }] })
  })
  assert.deepEqual(ret.models, ['Jarvis', 'outro'])
  assert.equal(r.state.enabled, false)
})
test('teste com o nome do combo protege chave e mantém a configuração ao falhar', async (t) => {
  const { dir, r } = setup(t)
  const result = await r.manage('activate', 'Jarvis', secret, ok, async (url, opt) => {
    assert.equal(url, base + '/chat/completions')
    assert.equal(new Headers(opt?.headers).get('Authorization'), 'Bearer ' + secret)
    assert.deepEqual(JSON.parse(String(opt?.body)), {
      model: 'Jarvis',
      messages: [{ role: 'user', content: 'Responda apenas OK.' }],
      stream: false,
    })
    return answer('OK')
  })
  assert.ok(result.ok)
  assert.ok(!readFileSync(path.join(dir, 'router-v1.bin')).includes(secret))
  assert.ok(!JSON.stringify(r.state).includes(secret))
  const reload = new Router(dir, codec)
  assert.equal(reload.state.enabled, true)
  const rejected = await reload.manage(
    'activate',
    'Outro',
    'invalida',
    ok,
    async () => new Response(secret, { status: 401 }),
  )
  assert.ok(!rejected.ok && !rejected.message.includes(secret))
  assert.equal(reload.state.model, 'Jarvis')
  await reload.manage('gemini', '', '', ok)
  assert.equal(reload.state.enabled, false)
  assert.ok(reload.state.protectedKey)
  await reload.manage('forget', '', '', ok)
  assert.ok(!new Router(dir, codec).state.protectedKey)
})
test('quota simulada no primeiro provedor, resposta de reserva no mesmo pedido ao combo', async () => {
  const calls: string[] = []
  let requests = 0
  const gateway: typeof fetch = async (_, opts) => {
    requests++
    const p = JSON.parse(String(opts?.body))
    assert.equal(p.model, 'Jarvis')
    assert.equal(p.messages.at(-1).content, 'Capital do Brasil?')
    for (const provider of ['principal', 'reserva']) {
      calls.push(provider)
      const res =
        provider === 'principal'
          ? new Response('', { status: 429 })
          : answer('<think>rascunho</think> Brasília.')
      if (res.status === 429) continue
      return res
    }
    throw Error()
  }
  const chat = new Chat({ enabled: true, key: '', model: 'Jarvis' }, gateway)
  assert.equal(await chat.ask('Capital do Brasil?', new AbortController().signal), 'Brasília.')
  assert.deepEqual(calls, ['principal', 'reserva'])
  assert.equal(requests, 1)
})
test('contexto das últimas quatro interações, só texto, sem ferramenta e sem dados de outra sessão', async () => {
  let length = 0
  const gateway: typeof fetch = async (_, opts) => {
    const p = JSON.parse(String(opts?.body))
    length = p.messages.length
    assert.ok(!p.tools && !p.audio)
    assert.equal(p.messages[0].role, 'system')
    return answer('Resposta')
  }
  const config = { enabled: true, key: secret, model: 'Jarvis' }
  const chat = new Chat(config, gateway)
  const signal = new AbortController().signal
  for (let i = 0; i < 7; i++) await chat.ask('Pergunta ' + i, signal)
  assert.equal(length, 10)
  await new Chat(config, gateway).ask('Olá', signal)
  assert.equal(length, 2)
})
test('sem resposta, conexão interrompida ou teste desautorizado não ativam o 9Router', async (t) => {
  const { r } = setup(t)
  for (const code of [400, 401, 402, 403, 404, 429, 500, 503]) {
    const result = await r.manage(
      'activate',
      'Jarvis',
      secret,
      ok,
      async () => new Response(secret, { status: code }),
    )
    assert.equal(result.ok, false)
    assert.ok(!result.message.includes(secret))
  }
  let authorized = true
  assert.ok(
    !(
      await r.manage(
        'activate',
        'Jarvis',
        secret,
        () => authorized,
        async () => {
          authorized = false
          return answer('OK')
        },
      )
    ).ok,
  )
  assert.ok(!(await r.manage('activate', 'Jarvis', secret, ok, async () => answer(''))).ok)
  assert.equal(r.state.enabled, false)
  assert.ok(!publicError(Error(secret)).includes(secret))
})
