import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanProject, projectEnv, ClaudeOutput, claudeArgs } from '../electron/projects.ts'
import { configuration } from '../src/connection.ts'
test('projetos têm um nome de pasta simples', () => {
  for (const value of ['../outro', 'C:\\app', 'NUL', 'a/b', 'CON', 'abc.', '..', '--help', 'x & y'])
    assert.throws(() => cleanProject(value))
  assert.equal(cleanProject('Café Aurora'), 'Café-Aurora')
})
test('CLI sem acesso a comandos, herança de chaves ou processos do Jarvis', () => {
  const source = {
    CLAUDECODE: '1',
    NODE_ENV: 'development',
    GEMINI_API_KEY: 'privada',
    NODE_OPTIONS: '--inspect',
    ANTHROPIC_API_KEY: 'teste',
    PATH: 'bin',
  }
  assert.deepEqual(projectEnv(source, true), { PATH: 'bin', ANTHROPIC_API_KEY: 'teste' })
  assert.deepEqual(projectEnv(source, false), { PATH: 'bin' })
  assert.ok(claudeArgs.includes('--restricted') && claudeArgs.includes('--strict-mcp-config'))
  assert.equal(claudeArgs[claudeArgs.indexOf('--tools') + 1], '')
})
test('stream-json exibe etapas e não usa resposta incompleta como site', () => {
  const output = new ClaudeOutput()
  const events: string[] = []
  for (const text of ['export default', '<<<C', 'SS>>>']) {
    output.line(
      JSON.stringify({ type: 'stream_event', event: { delta: { type: 'text_delta', text } } }),
      (l) => events.push(l),
    )
  }
  assert.match(events.join(' '), /App.tsx.*style.css/)
  assert.throws(() => output.files())
  output.line(JSON.stringify({ type: 'result', subtype: 'success', result: 'terminei' }), () => {})
  assert.throws(() => output.files())
  output.line(
    JSON.stringify({
      type: 'result',
      subtype: 'success',
      result: '<<<TSX>>>export default function App(){}<<<CSS>>>body{}<<<FIM>>>',
    }),
    () => {},
  )
  assert.equal(output.files().css, 'body{}')
})
test('a Live oferece as funções de organização e projeto uma única vez', () => {
  const names = JSON.stringify(configuration([]).tools)
  for (const name of [
    'ler_nota',
    'ler_skill',
    'criar_rotina',
    'apagar_rotina',
    'pedir_ao_claude_code',
  ])
    assert.equal(names.split('"name":"' + name + '"').length, 2)
})

test('funções de listagem sem argumentos omitem esquema vazio', () => {
  const tools = configuration([]).tools as {
    functionDeclarations?: { name: string; parameters?: unknown }[]
  }[]
  const list = tools
    .flatMap((t) => t.functionDeclarations || [])
    .filter((t) => t.name.startsWith('listar_'))
  assert.equal(list.length, 2)
  assert.ok(list.every((t) => t.parameters === undefined))
})
