import { existsSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
export const base = 'http://127.0.0.1:11434'
export type RouterState = { enabled: boolean; model: string; protectedKey: boolean; broken?: boolean }
export type RouterAction = 'list' | 'activate' | 'gemini' | 'forget' | 'open'
export type Result = { ok: boolean; message: string; models?: string[] }
export type VoiceEvent = { kind: 'ready' | 'thinking' } | { kind: 'heard' | 'answer' | 'error'; text: string } | { kind: 'audio'; pcm: string }
type Config = { enabled: boolean; model: string }
type Message = { role: 'user' | 'assistant' | 'system'; content: string }
export type LocalAction = (text: string, signal: AbortSignal) => Promise<string | undefined>
const valid = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,179}$/.test(v) && !/(?:[:.-]cloud)(?:$|[:.-])/i.test(v)
class Issue extends Error {}
export const publicError = (e: unknown) => e instanceof Issue ? e.message : 'O Ollama não respondeu. Abra o Ollama no Windows e tente novamente.'
async function request(endpoint: '/api/tags' | '/api/chat', body: object | null, signal: AbortSignal, fetcher: typeof fetch) {
  try {
    const r = await fetcher(base + endpoint, { method: body ? 'POST' : 'GET', redirect: 'error', headers: { 'Content-Type': 'application/json' }, signal, body: body ? JSON.stringify(body) : undefined })
    if (!r.ok) throw new Issue('O Ollama retornou erro ' + r.status + '. Confira se o modelo está instalado e cabe na memória.')
    return await r.json()
  } catch(e) { if(signal.aborted) throw new Issue('O Ollama demorou para responder. Tente um modelo menor.'); throw e }
}
async function installed(fetcher: typeof fetch, signal: AbortSignal) {
  const response = await request('/api/tags', null, signal, fetcher)
  if (!Array.isArray(response?.models)) throw new Issue('O Ollama não retornou os modelos instalados.')
  return [...new Set<string>(response.models.filter((x: any) => x && !x.remote_host && !x.remote_model && valid(x.name) && Number(x.size) > 0).map((x:any) => x.name))].slice(0, 200)
}
export class Chat {
  private history: Message[] = []
  private config: Config
  private fetcher: typeof fetch
  private action?: LocalAction
  constructor(config: Config, fetcher: typeof fetch = fetch, action?: LocalAction) { this.config=config; this.fetcher=fetcher; this.action=action }
  async ask(text: string, signal: AbortSignal, probe = false) {
    signal.throwIfAborted()
    if (!probe && this.action) { const reply = await this.action(text, signal); if (reply !== undefined) return reply }
    const user: Message = { role: 'user', content: text.slice(0, 1200) }
    if (!(await installed(this.fetcher, AbortSignal.any([signal, AbortSignal.timeout(10000)]))).includes(this.config.model)) throw new Issue('Modelo local não instalado. Selecione um modelo em Ajustes.')
    const messages: Message[] = probe ? [user] : [{ role: 'system', content: 'Você é Jarvis, assistente pessoal. Responda em português brasileiro, diretamente para fala, em até 45 palavras. Não invente ações: neste modo apenas comandos explícitos de abertura são tratados pelo aplicativo. Não diga que executou algo sem confirmação real. Hora local: '+new Date().toLocaleString('pt-BR') }, ...this.history, user]
    const r = await request('/api/chat', { model: this.config.model, messages, stream: false, think: false, keep_alive: '2m', options: { num_ctx: 2048, num_predict: 100, temperature: 0.3 } }, AbortSignal.any([signal, AbortSignal.timeout(120000)]), this.fetcher)
    const content = r?.message?.content
    const answer = typeof content === 'string' ? content.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim().slice(0, 550) : ''
    if (!answer) throw new Issue('O Ollama não devolveu texto. Escolha um modelo de conversa leve.')
    if (!probe) this.history = [...this.history, user, { role: 'assistant' as const, content: answer }].slice(-6)
    return answer
  }
}
export class Router {
  private file: string
  private config: Config = { enabled: true, model: '' }
  private busy = false
  constructor(dir: string, _codec?: unknown) {
    this.file = path.join(dir, 'ollama-v1.json')
    if (existsSync(this.file)) try { const a = JSON.parse(readFileSync(this.file, 'utf8')); if(typeof a.enabled === 'boolean' && (a.model === '' || valid(a.model))) this.config = a } catch {}
  }
  get state(): RouterState { return { ...this.config, protectedKey: false } }
  chat(action?: LocalAction) { if (!this.config.enabled || !valid(this.config.model)) throw new Issue('Selecione um modelo local em Ajustes > Ollama.'); return new Chat(this.config, fetch, action) }
  private save(value: Config) { const tmp = this.file + '.tmp'; try { writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 }); renameSync(tmp, this.file); this.config = value } finally { rmSync(tmp,{force:true}) } }
  async manage(action: RouterAction, model: string, _key: string, allowed: () => boolean, fetcher: typeof fetch = fetch): Promise<Result> {
    if (this.busy || !allowed()) return { ok:false, message:'Encerre a conversa ou aguarde o teste.' }
    this.busy = true
    try {
      if(action==='forget') { this.save({enabled:true,model:''}); return {ok:true,message:'Modelo removido do Jarvis, sem apagar do Ollama.'} }
      if(action==='gemini') { this.save({...this.config,enabled:false}); return {ok:true,message:'Gemini Live selecionado.'} }
      const models = await installed(fetcher, AbortSignal.timeout(10000))
      if(action==='list') return {ok:true,models,message: models.length?'Escolha um modelo já instalado.':'Nenhum modelo local encontrado. Abra o Ollama e baixe um modelo leve, por exemplo qwen2.5:3b.'}
      if(action!=='activate'||!valid(model.trim())||!models.includes(model.trim())) throw new Issue('Escolha um modelo local da lista. Modelos na nuvem não são aceitos.')
      const value = {enabled:true,model:model.trim()}
      await new Chat(value,fetcher).ask('Responda apenas OK.',new AbortController().signal,true)
      if(!allowed()) throw new Issue('Teste interrompido; configuração anterior mantida.')
      this.save(value);return {ok:true,message:'Ollama conectado. Clique na esfera e aguarde a saudação.'}
    } catch(e) { return {ok:false,message:publicError(e)} } finally{this.busy=false}
  }
}
