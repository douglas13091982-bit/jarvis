import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { Organizer, schedule } from '../electron/organizer.ts'
import { configuration } from '../src/connection.ts'
import { Supervisor } from '../electron/policy.ts'
function fixture(t: import('node:test').TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), 'jarvis-desk-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  return { root, d: new Organizer(root) }
}
const work = { signal: new AbortController().signal, approve: async () => {}, step: () => {} }
test('skills, agenda e preferências persistem e releem arquivos editados', async (t) => {
  const { root, d } = fixture(t)
  assert.equal(d.profile().skills.length, 3)
  const text = String((await d.tool('ler_nota', { titulo: 'Agenda' }, work)).conteudo)
  assert.equal(text.match(/^\d\d:\d\d: /gm)?.length, 3)
  writeFileSync(path.join(d.dir('skills'), 'Outra.md'), '# Nova\nQuando usar: viajar\nUse o mapa.')
  assert.equal(d.profile().skills.length, 4)
  assert.match(String((await d.tool('ler_skill', { nome: 'nova' }, work)).conteudo), /mapa/)
  d.set({ voice: 'Kore', theme: 'Âmbar', size: 'Grande' })
  const again = new Organizer(root)
  assert.equal(again.snapshot().prefs.theme, 'Âmbar')
  const config = configuration([], undefined, again.profile())
  assert.equal(config.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName, 'Kore')
  assert.match(String(config.systemInstruction), /viajar/)
})
test('rotina respeita os dias, horário, pausa e disparo único mesmo após reiniciar', (t) => {
  const { root, d } = fixture(t)
  const date = new Date(2026, 11, 21, 9)
  const r = d.add('09:00', [1], 'Bom dia')
  assert.equal(d.due(new Date(+date - 1000)).length, 0)
  d.change(r.id, 'pause')
  assert.deepEqual(d.due(date), [])
  d.change(r.id, 'resume')
  assert.equal(d.due(date).length, 1)
  const again = new Organizer(root)
  assert.deepEqual(again.due(date), [])
  assert.deepEqual(again.due(new Date(2026, 11, 22, 9)), [])
  assert.equal(again.due(new Date(2026, 11, 28, 9)).length, 1)
  again.change(r.id, 'delete')
  assert.deepEqual(again.snapshot().routines, [])
  assert.throws(() => schedule('25:89', [7], 'x'))
  assert.throws(() => schedule('00:00', [], 'x'))
})
test('aviso relê a agenda e exclui notas alheias e conteúdo da legenda', (t) => {
  const { d } = fixture(t)
  const r = d.add('08:00', [1], 'Bom dia')
  writeFileSync(path.join(d.dir('notes'), 'agenda.md'), '10:00: consulta')
  writeFileSync(path.join(d.dir('notes'), 'diário.md'), 'assunto privado')
  const n = d.notice(r)
  assert.match(n.prompt, /10:00: consulta/)
  assert.match(n.prompt, /São Paulo/)
  assert.doesNotMatch(n.prompt, /assunto privado/)
  assert.doesNotMatch(n.label, /consulta/)
  assert.equal(d.get(r.id).ultimaVez, '')
})
test('alterações por voz exigem autorização e preservam mudanças concorrentes', async (t) => {
  const { d } = fixture(t)
  const dest = path.join(d.dir('notes'), 'agenda.md')
  const args = { titulo: 'agenda', texto: 'novo' }
  await assert.rejects(
    d.tool('salvar_nota', args, {
      ...work,
      approve: async () => {
        writeFileSync(dest, 'modificado')
      },
    }),
  )
  assert.equal(readFileSync(dest, 'utf8'), 'modificado')
  await assert.rejects(d.tool('salvar_nota', { ...args, titulo: '../teste' }, work))
  const g = new Supervisor(
    () => {},
    () => {},
  )
  const request = await g.run('1', 'Salvar', (w) => d.tool('salvar_nota', args, w), true)
  assert.equal(request.needs_confirmation, true)
  g.answer(g.state.pending!.id, 'não')
  await new Promise((ok) => setTimeout(ok, 5))
  assert.equal(readFileSync(dest, 'utf8'), 'modificado')
  await d.tool('salvar_nota', args, work)
  assert.equal(readFileSync(dest, 'utf8'), 'novo')
})

test('previsão avulsa não envia a agenda e nomes curtos não coincidem por engano', (t) => {
  const { d } = fixture(t)
  writeFileSync(path.join(d.dir('notes'), 'dia.md'), 'diário pessoal')
  writeFileSync(path.join(d.dir('notes'), 'projeto.md'), 'gravar no sábado')
  assert.doesNotMatch(
    d.notice(d.add('08:15', [3], 'Previsão do tempo amanhã')).prompt,
    /gravar vídeo/,
  )
  assert.doesNotMatch(d.notice(d.add('07:00', [2], 'Bom dia')).prompt, /diário pessoal/)
  assert.match(d.notice(d.add('07:15', [2], 'Ler a nota projeto')).prompt, /gravar no sábado/)
})
