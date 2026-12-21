import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { explainError, readEnvKey, type KeyStatus, type TokenResult } from './shared.ts'
type Codec = {
  isEncryptionAvailable(): boolean
  encryptString(s: string): Buffer
  decryptString(b: Buffer): string
}

export function cleanKey(input: unknown) {
  if (typeof input !== 'string' || input.length > 800) return ''
  let key = input.trim()
  if (/^(?:export\s+)?GEMINI_API_KEY\s*=/i.test(key))
    key = readEnvKey(key.replace(/gemini_api_key/i, 'GEMINI_API_KEY'))
  else key = key.replace(/^(["'])(.*)\1$/, '$2').trim()
  key = key.trim()
  if (
    !/^[a-zA-Z0-9_.~-]{16,512}$/.test(key) ||
    /cole_?a?_?sua_?chave|your_api_key|exemplo/i.test(key)
  )
    return ''
  return key
}
export class GeminiKeys {
  private dest: string
  private codec: Codec
  private files: string[]
  private env: () => string
  private candidate?: { id: string; secret: string; timer: ReturnType<typeof setTimeout> }
  constructor(dir: string, codec: Codec, env: () => string, dev?: string) {
    this.dest = path.join(dir, 'gemini-v1.bin')
    this.files = [path.join(dir, '.env'), ...(dev ? [path.join(dev, '.env')] : [])]
    this.codec = codec
    this.env = env
  }
  private resolve() {
    if (existsSync(this.dest)) {
      try {
        const key = cleanKey(this.codec.decryptString(readFileSync(this.dest)))
        if (key) return { key, source: 'Painel · protegida pelo Windows' }
      } catch {}
      return {
        key: '',
        source: 'Chave do painel ilegível. Salve outra chave ou remova a anterior.',
      }
    }
    const key = cleanKey(this.env())
    if (key) return { key, source: 'Variável do Windows' }
    for (const f of this.files) {
      try {
        const k = cleanKey(readEnvKey(readFileSync(f, 'utf8')))
        if (k) return { key: k, source: 'Arquivo .env' }
      } catch {}
    }
    return { key: '', source: 'Nenhuma chave configurada' }
  }
  current() {
    return this.resolve().key
  }
  status(): KeyStatus {
    const { key, source } = this.resolve()
    return { configured: !!key, source, saved: existsSync(this.dest) }
  }
  discard() {
    if (this.candidate) clearTimeout(this.candidate.timer)
    this.candidate = undefined
  }
  stage(secret: string) {
    this.discard()
    const id = randomUUID()
    this.candidate = { id, secret, timer: setTimeout(() => this.discard(), 45000) }
    return id
  }
  finish(id: unknown, accepted: boolean) {
    const c = this.candidate
    if (!c || id !== c.id) return false
    this.discard()
    if (!accepted || !cleanKey(c.secret) || !this.codec.isEncryptionAvailable()) return false
    const tmp = this.dest + '.' + randomUUID() + '.tmp'
    try {
      const encrypted = this.codec.encryptString(c.secret)
      if (this.codec.decryptString(encrypted) !== c.secret) return false
      writeFileSync(tmp, encrypted, { mode: 0o600, flag: 'wx' })
      renameSync(tmp, this.dest)
      return true
    } finally {
      rmSync(tmp, { force: true })
    }
  }
  remove() {
    this.discard()
    rmSync(this.dest, { force: true })
  }
}
export async function requestTicket(
  secret: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<TokenResult> {
  if (!secret) return { ok: false, message: 'Cole uma chave do Google AI Studio em Ajustes.' }
  try {
    const r = await request('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': secret },
      body: JSON.stringify({ uses: 1 }),
      signal,
      redirect: 'error',
    })
    const body = (await r.json().catch(() => null)) as {
      name?: unknown
      error?: { message?: string; status?: string }
    } | null
    if (!r.ok || typeof body?.name !== 'string' || !body.name.startsWith('auth_tokens/'))
      return {
        ok: false,
        message: explainError(r.status, [body?.error?.status, body?.error?.message].join(' ')),
      }
    return { ok: true, token: body.name }
  } catch {
    return { ok: false, message: explainError(0, signal.aborted ? 'timeout' : '') }
  }
}
