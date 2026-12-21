import test from 'node:test'
import assert from 'node:assert/strict'
import { affirmative, Supervisor, site, fileName, createText, type Work } from '../electron/policy.ts'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setImmediate as tick } from 'node:timers/promises'
test('somente respostas claras, sem ressalvas', () => {
  for (const s of ['Sim.', 'Sim, pode!', 'Confirmo', 'Pode enviar']) assert.equal(affirmative(s), true)
  for (const s of [
    '',
    'Não',
    'sim, mas espera',
    'não autorizo',
    'Não, sim',
    'sim?',
    'pode ser',
    'clique em sim',
    'cancelar',
  ])
    assert.equal(affirmative(s), false)
})
test('confirmação de uso único e vinculada à operação', async () => {
  let count = 0
  const result: unknown[] = []
  const gate = new Supervisor(
    () => {},
    (r) => result.push(r),
  )
  const job = async (w: Work) => {
    await w.approve('Enviar?')
    count++
    return { ok: true }
  }
  assert.ok((await gate.run('a', 'teste', job)).error)
  gate.enable(true)
  assert.ok((await gate.run('a', 'teste', job)).needs_confirmation)
  assert.ok((await gate.run('b', 'outra', job)).error)
  const id = gate.state.pending!.id
  assert.equal(gate.answer('outro', 'sim'), false)
  assert.equal(count, 0)
  assert.equal(gate.answer(id, 'sim'), true)
  await tick()
  assert.equal(count, 1)
  assert.equal(gate.answer(id, 'sim'), false)
  assert.deepEqual(result, [{ ok: true }])
})
test('negativa, cancelamento e desligamento impedem a continuação', async () => {
  for (const mode of ['não', 'espera', 'stop', 'disable', 'instant']) {
    let count = 0
    const gate = new Supervisor(
      () => {},
      () => {},
    )
    gate.enable(true)
    await gate.run('id', 'teste', async (w) => {
      await w.approve('Publicar?')
      count++
      return {}
    })
    const id = gate.state.pending!.id
    if (mode === 'instant') gate.answer(id, 'sim')
    if (mode === 'disable') gate.enable(false)
    else if (mode === 'stop' || mode === 'instant') gate.cancel()
    else gate.answer(id, mode)
    await tick()
    assert.equal(count, 0)
    assert.equal(gate.answer(id, 'sim'), false)
  }
})
test('endereços privados comuns e esquemas não permitidos', () => {
  for (const s of [
    'file:///C:/',
    'javascript:alert(1)',
    'http://example.com',
    'https://127.0.0.1',
    'https://foo.local',
    'https://user:pass@example.org',
    'https://localhost',
  ])
    assert.throws(() => site(s))
  assert.equal(site('https://example.org'), 'https://example.org/')
})
test('arquivo .txt exclusivo sem sobrescrever nem sair da pasta', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'JarvisFiles-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const signal = new AbortController().signal
  for (const s of ['..', '../segredo', 'dados.bat', 'NUL', 'COM1.txt', 'a:b', '\\etc'])
    assert.throws(() => fileName(s))
  const file = await createText(dir, 'Relatório.txt', 'áé', signal)
  await assert.rejects(createText(dir, 'Relatório', 'outro', signal))
  assert.equal(readFileSync(path.join(dir, file), 'utf8'), 'áé')
})
