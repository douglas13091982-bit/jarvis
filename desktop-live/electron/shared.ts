import type { Snapshot, Diagram, Turn } from './features'
export const MODEL = 'gemini-4-live'
export type Command =
  'toggle' | 'stop' | 'vision' | 'blind' | 'refresh' | 'sources' | 'settings' | 'review' | 'cleared'
export type TokenResult = { ok: true; token: string } | { ok: false; message: string }
export type LiveStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error'
export type Rect = { x: number; y: number; width: number; height: number }
import type { ActionUpdate, ToolResult } from './controls'
import type { Preferences, Notice, Profile } from './desk'
export type KeyStatus = { source: string; configured: boolean; saved: boolean }
export type Caption = {
  user: string
  assistant: string
  message: string
  notice: string
  error: boolean
}
export interface JarvisAPI {
  router(
    action: import('./router').RouterAction,
    model?: string,
    key?: string,
  ): Promise<import('./router').Result>
  routing(): Promise<boolean>
  localStart(): Promise<boolean>
  localPcm(data: string): void
  localEvent(fn: (e: import('./router').VoiceEvent) => void): () => void
  beginKey(value: string): Promise<TokenResult & { id?: string }>
  finishKey(id: string, ok: boolean): Promise<boolean>
  removeKey(): Promise<boolean>
  aiStudio(): Promise<void>
  caption(value: Caption): void
  onCaption(fn: (v: Caption) => void): () => void
  profile(): Promise<Profile>
  prefs(): Promise<Preferences>
  appearance(fn: (p: Preferences) => void): () => void
  notify(fn: (n: Notice) => void): () => void
  manage(action: string, args: Record<string, unknown>): Promise<string>
  task(id: string, name: string, args: Record<string, unknown>): Promise<ToolResult>
  answer(id: string, choice: string): Promise<boolean>
  cancel(id?: string): Promise<void>
  control(on: boolean): Promise<boolean>
  stopProject(): Promise<void>
  chrome(): Promise<boolean>
  windows(): Promise<{ title: string; id: string }[]>
  choose(id: string): Promise<boolean>
  actions(fn: (update: ActionUpdate) => void): () => void
  snapshot(): Promise<Snapshot>
  memories(): Promise<string[]>
  record(turn: Turn, complete: boolean): Promise<string>
  forget(id: string): Promise<boolean>
  clear(): Promise<boolean>
  panel(sources?: boolean): void
  draw(d: Diagram): Promise<boolean>
  diagram(): Promise<Diagram | null>
  dismiss(): void
  frame(epoch: number): Promise<string | null>
  vision(value: boolean): Promise<number>
  openSource(url: string): Promise<boolean>
  configured(): Promise<boolean>
  token(): Promise<TokenResult>
  setup(): Promise<void>
  ready(): void
  subscribe(handler: (command: Command) => void): () => void
  active(value: boolean): void
}
export function readEnvKey(contents: string): string {
  const line = contents.split(/\r?\n/).find((s) => /^\s*(?:export\s+)?GEMINI_API_KEY\s*=/.test(s))
  if (!line) return ''
  const val = line.slice(line.indexOf('=') + 1).trim()
  return val.startsWith('"') || val.startsWith("'")
    ? (val.match(/^(['"])(.*?)\1\s*(?:#.*)?$/)?.[2] ?? '')
    : val.replace(/\s+#.*$/, '').trim()
}
export function placeWindow(
  area: Rect,
  size: { width: number; height: number },
  saved?: { x: number; y: number },
) {
  const x = Number.isFinite(saved?.x) ? saved!.x : area.x + area.width - size.width - 14
  const y = Number.isFinite(saved?.y) ? saved!.y : area.y + area.height - size.height - 14
  return {
    x: Math.round(
      Math.min(Math.max(x, area.x), Math.max(area.x, area.x + area.width - size.width)),
    ),
    y: Math.round(
      Math.min(Math.max(y, area.y), Math.max(area.y, area.y + area.height - size.height)),
    ),
  }
}
export function explainError(code: unknown, details = ''): string {
  const text = String(details).toLowerCase()
  if (/prepayment|credits.*depleted|billing|payment/.test(text))
    return 'O projeto Gemini está sem créditos ou com problema de cobrança. Confira o Google AI Studio.'
  if (/unrestricted|dormant|key.*blocked for inactivity/.test(text))
    return 'O Google bloqueou o uso desta chave antiga. Verifique a chave ou crie uma nova no Google AI Studio.'
  if (/api.key.leaked|reported as leaked|key.*compromised/.test(text))
    return 'O Google bloqueou essa chave por exposição. Crie outra no Google AI Studio.'
  if (
    /api.key.service.blocked|api.key.http.referrer.blocked|api.key.ip.address.blocked|requests from referer|service.disabled/.test(
      text,
    )
  )
    return 'A chave ou o projeto não permite o acesso ao Gemini Live. Confira as restrições da chave no Google AI Studio.'
  if (/voice.*(invalid|unsupported|not found|not supported)/.test(text))
    return 'Voz indisponível. Escolha outra em Ajustes e teste novamente.'
  if (/(model.*not found|model.*not supported|model.*not available)/.test(text))
    return 'O modelo Gemini 4 Live está indisponível para este projeto.'
  if (
    code === 401 ||
    code === 403 ||
    /api.key.not.valid|unauthenticated|permission.denied|invalid.api.key/.test(text)
  )
    return 'A chave Gemini foi recusada. Verifique a chave e as permissões do projeto.'
  if (code === 429 || /quota|resource.exhausted|rate.limit/.test(text))
    return 'Limite do Gemini atingido. Aguarde ou confira a cota do seu projeto.'
  if (code === 404 || /not.found|unsupported.model/.test(text))
    return 'O projeto não tem acesso ao Gemini 4 Live. Confira a disponibilidade no AI Studio.'
  if (/microphone|notallowederror|notfounderror|notreadableerror/.test(text))
    return 'Não consegui acessar o microfone. Confira o dispositivo e a permissão do Windows.'
  if (/timeout|aborterror/.test(text)) return 'A conexão demorou demais. Tente novamente.'
  if (code === 400 || code === 1008 || /invalid.argument|invalid.json/.test(text))
    return 'O Gemini recusou a configuração. Confira o modelo e a chave no AI Studio.'
  return 'Não consegui conectar ao Gemini Live. Confira a internet e tente novamente.'
}
