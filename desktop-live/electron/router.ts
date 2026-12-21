import { existsSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'

export const base = 'http://127.0.0.1:20128/v1'
export type RouterState = {
  enabled: boolean
  model: string
  protectedKey: boolean
  broken?: boolean
}
export type RouterAction = 'list' | 'activate' | 'gemini' | 'forget' | 'open'
export type Result = { ok: boolean; message: string; models?: string[] }
export type VoiceEvent =
  | { kind: 'ready' | 'thinking' }
  | { kind: 'heard' | 'answer' | 'error'; text: string }
  | { kind: 'audio'; pcm: string }
type Config = { enabled: boolean; model: string; key: string }
type Codec = {
  isEncryptionAvailable(): boolean
  encryptString(s: string): Buffer
  decryptString(b: Buffer): string
}
type Message = { role: 'user' | 'assistant' | 'system'; content: string }
const valid = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 180 && !/[\u0000-\u001f\u007f]/.test(v)
class Issue extends Error {}
export const publicError = (e: unknown) =>
  e instanceof Issue
    ? e.message
    : 'Falha na conexão local. Abra o 9Router no Windows e confira a porta 20128.'
async function request(
  key: string,
  body: object | null,
  signal: AbortSignal,
  fetcher: typeof fetch,
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (key) headers.Authorization = 'Bearer ' + key
  try {
    const r = await fetcher(base + (body ? '/chat/completions' : '/models'), {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers,
      signal,
      body: body ? JSON.stringify(body) : undefined,
    })
    if ([401, 403].includes(r.status))
      throw new Issue('Acesso recusado. Confira a chave do 9Router e as contas do combo.')
    if ([402, 429, 503].includes(r.status))
      throw new Issue('Sem cota ou modelo disponível. Confira o combo e as contas no 9Router.')
    if (r.status === 404 || r.status === 400)
      throw new Issue('Verifique o nome do combo ou modelo e o suporte a chat no 9Router.')
    if (!r.ok)
      throw new Issue('O 9Router retornou erro ' + r.status + '. Confira os provedores do combo.')
    return await r.json()
  } catch (e) {
    if (signal.aborted) throw new Issue('O 9Router demorou para responder. Tente novamente.')
    throw e
  }
}
export class Chat {
  private history: Message[] = []
  private config: Config
  private fetcher: typeof fetch
  constructor(config: Config, fetcher: typeof fetch = fetch) {
    this.config = config
    this.fetcher = fetcher
  }
  async ask(text: string, signal: AbortSignal, probe = false) {
    const user: Message = { role: 'user', content: text.slice(0, 1200) }
    const messages: Message[] = probe
      ? [user]
      : [
          {
            role: 'system',
            content:
              'Você é Jarvis. Responda em português do Brasil, diretamente para fala, em até 60 palavras, sem markdown. Neste modo só há conversa. Não alegue acessar a tela, navegar, salvar notas, executar comandos ou usar ferramentas. Hora local: ' +
              new Date().toLocaleString('pt-BR'),
          },
          ...this.history,
          user,
        ]
    const r = await request(
      this.config.key,
      { model: this.config.model, messages, stream: false },
      AbortSignal.any([signal, AbortSignal.timeout(90000)]),
      this.fetcher,
    )
    const content = r?.choices?.[0]?.message?.content
    const answer =
      typeof content === 'string'
        ? content
            .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '')
            .trim()
            .slice(0, 550)
        : ''
    if (!answer) throw new Issue('Sem resposta de texto. Escolha um modelo de conversa no 9Router.')
    if (!probe)
      this.history = [...this.history, user, { role: 'assistant' as const, content: answer }].slice(
        -8,
      )
    return answer
  }
}
export class Router {
  private file: string
  private codec: Codec
  private config: Config = { enabled: false, model: 'Jarvis', key: '' }
  private broken = false
  private busy = false
  constructor(dir: string, codec: Codec) {
    this.file = path.join(dir, 'router-v1.bin')
    this.codec = codec
    if (existsSync(this.file)) {
      try {
        const a = JSON.parse(codec.decryptString(readFileSync(this.file)))
        if (typeof a.enabled !== 'boolean' || !valid(a.model) || typeof a.key !== 'string')
          throw Error()
        this.config = a
      } catch {
        this.broken = true
      }
    }
  }
  get state(): RouterState {
    return {
      enabled: this.config.enabled || this.broken,
      model: this.config.model,
      protectedKey: !!this.config.key,
      broken: this.broken,
    }
  }
  chat() {
    if (this.broken || !this.config.enabled) throw new Issue('Abra Ajustes e reconecte o 9Router.')
    return new Chat(this.config)
  }
  private save(value: Config) {
    const tmp = this.file + '.tmp'
    try {
      if (!this.codec.isEncryptionAvailable()) throw Error()
      const data = this.codec.encryptString(JSON.stringify(value))
      if (this.codec.decryptString(data) !== JSON.stringify(value)) throw Error()
      writeFileSync(tmp, data, { mode: 0o600 })
      renameSync(tmp, this.file)
      this.config = value
      this.broken = false
    } catch {
      throw new Issue('O Windows não conseguiu proteger os ajustes. O modo anterior foi mantido.')
    } finally {
      rmSync(tmp, { force: true })
    }
  }
  async manage(
    action: RouterAction,
    model: string,
    key: string,
    allowed: () => boolean,
    fetcher: typeof fetch = fetch,
  ): Promise<Result> {
    if (this.busy || !allowed())
      return { ok: false, message: 'Encerre a conversa ou aguarde o teste.' }
    this.busy = true
    try {
      if (action === 'forget') {
        rmSync(this.file, { force: true })
        this.config = { enabled: false, model: 'Jarvis', key: '' }
        this.broken = false
        return { ok: true, message: 'Conexão removida. Gemini Live selecionado.' }
      }
      if (action === 'gemini') {
        if (this.broken) throw new Issue('Remova a conexão ilegível antes de trocar.')
        if (this.config.enabled) this.save({ ...this.config, enabled: false })
        return { ok: true, message: 'Gemini Live selecionado.' }
      }
      const secret = key.trim() || this.config.key
      if (secret && !/^[!-~]{1,1024}$/.test(secret))
        throw new Issue('Cole apenas a chave do 9Router, sem espaços.')
      if (action === 'list') {
        const response = await request(secret, null, AbortSignal.timeout(12000), fetcher)
        if (!Array.isArray(response?.data))
          throw new Issue('O 9Router não retornou uma lista de modelos.')
        const models = response.data
          .map((item: { id?: string }) => item?.id)
          .filter(valid)
          .slice(0, 1000)
        return {
          ok: true,
          models,
          message: models.length
            ? 'Lista carregada. Escolha o combo ou digite o nome exato.'
            : 'Nenhum modelo listado. Digite o nome do combo.',
        }
      }
      if (action !== 'activate' || !valid(model.trim()))
        throw new Issue('Informe o nome do combo ou modelo.')
      const value = { enabled: true, key: secret, model: model.trim() }
      await new Chat(value, fetcher).ask('Responda apenas OK.', new AbortController().signal, true)
      if (!allowed()) throw new Issue('Teste interrompido. A configuração anterior foi mantida.')
      this.save(value)
      return {
        ok: true,
        message: '9Router conectado. Clique na esfera e espere o fim da saudação.',
      }
    } catch (e) {
      return { ok: false, message: publicError(e) }
    } finally {
      this.busy = false
    }
  }
}
