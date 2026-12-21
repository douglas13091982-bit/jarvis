import { isIP } from 'node:net'
import path from 'node:path'
import { writeFile } from 'node:fs/promises'
import type { ActionState } from './controls.ts'
export class Refusal extends Error {}
export function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Refusal(why)
}
export function field(s: unknown, max = 500) {
  check(
    typeof s === 'string' && s.trim() && s.length <= max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s),
    'Texto ausente, muito longo ou inválido.',
  )
  return s
}
export function site(input: unknown) {
  let u: URL
  try {
    u = new URL(field(input, 2048))
  } catch {
    throw new Refusal('Informe um endereço HTTPS válido.')
  }
  check(
    u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      !isIP(u.hostname) &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) &&
      !/(^|\.)(local|localhost|internal|lan|home|test|invalid)$/i.test(u.hostname),
    'Use um site público HTTPS sem credenciais.',
  )
  return u.href
}
export function fileName(value: unknown) {
  const stem = field(value, 90)
    .replace(/\.txt$/i, '')
    .trim()
  check(
    /^[\p{L}\p{N} _()-]+$/u.test(stem) && !/^(con|aux|prn|nul|com\d|lpt\d)$/i.test(stem),
    'Escolha um nome simples para o texto.',
  )
  return stem + '.txt'
}
export async function createText(dir: string, name: string, text: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const file = fileName(name)
  try {
    await writeFile(path.join(dir, file), field(text, 20000), {
      flag: 'wx',
      encoding: 'utf8',
      signal,
    })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST')
      throw new Refusal('Esse arquivo já existe. Escolha outro nome.')
    throw e
  }
  return file
}
export function affirmative(text: string) {
  const words = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[.!]+$/, '')
    .replace(/[,\s]+/g, ' ')
  return /^(?:sim|confirmo|autorizo|pode|sim (?:pode|confirmo|autorizo)|pode (?:enviar|continuar|executar|publicar|apagar|salvar))$/.test(
    words,
  )
}
export type Result = Record<string, unknown>
export type Work = {
  signal: AbortSignal
  approve: (description: string) => Promise<void>
  step: (name: string) => void
}
type Pending = {
  id: string
  label: string
  allow: () => void
  deny: () => void
  timer: ReturnType<typeof setTimeout>
}
export class Supervisor {
  state: ActionState = { enabled: false, events: [], pending: null }
  private pending?: Pending
  private job?: { controller: AbortController; id: string }
  private changed: () => void
  private later: (value: Result) => void
  constructor(changed: () => void, later: (value: Result) => void) {
    this.changed = changed
    this.later = later
  }
  log(label: string, status: 'work' | 'done' | 'error' | 'ask') {
    this.state.events.unshift({ at: Date.now(), status, label: label.slice(0, 240) })
    this.state.events.length = Math.min(this.state.events.length, 200)
    this.changed()
  }
  private clear() {
    if (this.pending) clearTimeout(this.pending.timer)
    this.pending = undefined
    this.state.pending = null
    this.changed()
  }
  cancel(id?: string) {
    if (id && this.job?.id !== id) return
    const previous = this.job
    this.job = undefined
    previous?.controller.abort()
    this.pending?.deny()
    this.clear()
    if (previous) this.log('Tarefa interrompida', 'error')
  }
  enable(on: boolean) {
    this.state.enabled = on
    if (!on) this.cancel()
    this.changed()
  }
  answer(id: string, choice: string) {
    const p = this.pending
    if (!p || id !== p.id) return false
    this.clear()
    if (affirmative(choice)) {
      p.allow()
      return true
    }
    p.deny()
    return false
  }
  async run(
    id: string,
    label: string,
    perform: (w: Work) => Promise<Result>,
    personal = false,
  ): Promise<Result> {
    if (!personal && !this.state.enabled)
      return { error: 'Ative o controle do PC no Painel, em Ações.' }
    if (this.job)
      return { error: 'Já existe uma tarefa em andamento. Aguarde a resposta ou cancele.' }
    const job = { controller: new AbortController(), id },
      signal = job.controller.signal
    this.job = job
    this.log(label, 'work')
    let first = true
    return new Promise<Result>((resolve) => {
      const deliver = (value: Result) => {
        if (first) {
          first = false
          resolve(value)
        } else if (!signal.aborted) this.later(value)
      }
      const work: Work = {
        signal,
        step: (name) => {
          signal.throwIfAborted()
          this.log(name, 'work')
        },
        approve: async (description) => {
          signal.throwIfAborted()
          await new Promise<void>((allow, reject) => {
            const token = crypto.randomUUID()
            const deny = () =>
              reject(new Refusal('Confirmação ausente ou recusada. A ação foi cancelada.'))
            const timer = setTimeout(() => this.answer(token, ''), 60000)
            this.pending = { id: token, label: description, allow, deny, timer }
            this.state.pending = { id: token, label: description }
            this.log('Aguardando confirmação · ' + label, 'ask')
            deliver({
              needs_confirmation: true,
              acao: description,
              instrucao:
                'Leia a ação e pergunte se pode executar. Aguarde a decisão. Não chame a ferramenta novamente.',
            })
          })
          signal.throwIfAborted()
        },
      }
      Promise.resolve()
        .then(() => {
          signal.throwIfAborted()
          return perform(work)
        })
        .then((out) => {
          signal.throwIfAborted()
          this.log(label, 'done')
          deliver(out)
        })
        .catch((err) => {
          const reason = signal.aborted
            ? 'Tarefa interrompida.'
            : err instanceof Refusal
              ? err.message
              : 'Não consegui concluir esta ação. Confira o programa e tente novamente.'
          if (!signal.aborted) this.log(label + ' · ' + reason, 'error')
          deliver({ error: reason })
        })
        .finally(() => {
          if (this.job === job) {
            this.job = undefined
            this.clear()
          }
        })
    })
  }
}
