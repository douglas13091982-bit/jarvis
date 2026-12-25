import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { check, field, Refusal } from './policy.ts'
export type App = { Name: string; AppID: string }
const fold = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
// Terminais e ferramentas de sistema continuam fora do alcance do operador.
const blocked =
  /powershell|prompt de comando|command prompt|terminal|\bcmd\b|regedit|registro|registry|git bash|\bwsl\b|ubuntu|gerenciador de tarefas|task manager|^(executar|run)$/
const aliases: Record<string, string> = {
  calc: 'calculadora',
  notepad: 'bloco de notas',
  paint: 'paint',
}
export function findApp(apps: App[], input: unknown): App {
  const asked = fold(field(input, 80))
  const wanted = aliases[asked] ?? asked
  const safe = apps.filter((a) => !blocked.test(fold(a.Name)) && !blocked.test(fold(a.AppID)))
  const exact = safe.filter((a) => fold(a.Name) === wanted || fold(a.Name) === asked)
  const near = safe.filter((a) => fold(a.Name).includes(wanted) || fold(a.Name).includes(asked))
  const found = exact[0] ?? near.sort((a, b) => a.Name.length - b.Name.length)[0]
  check(found, 'Não achei esse aplicativo no Menu Iniciar ou ele não é permitido.')
  return found
}
const system = (...p: string[]) => path.join(process.env.SystemRoot || 'C:\\Windows', ...p)
let cache: Promise<App[]> | undefined
export function listApps() {
  cache ??= new Promise<App[]>((resolve, reject) => {
    execFile(
      system('System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress',
      ],
      { windowsHide: true, encoding: 'utf8', timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
      (err, out) => {
        try {
          if (err) throw err
          resolve([JSON.parse(out)].flat() as App[])
        } catch {
          cache = undefined
          reject(new Refusal('Não consegui listar os aplicativos do Windows.'))
        }
      },
    )
  })
  return cache
}
export async function openApp(name: unknown, signal?: AbortSignal) {
  const found = findApp(await listApps(), name)
  signal?.throwIfAborted()
  await new Promise<void>((resolve, reject) => {
    const cp = spawn(system('explorer.exe'), ['shell:AppsFolder\\' + found.AppID], {
      shell: false,
      stdio: 'ignore',
    })
    cp.once('error', () => reject(new Refusal('Não consegui abrir o aplicativo.')))
    cp.once('spawn', () => {
      cp.unref()
      resolve()
    })
  })
  return found.Name
}
