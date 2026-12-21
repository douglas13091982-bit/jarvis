import {
  GoogleGenAI,
  Modality,
  Type,
  type LiveServerMessage,
  type Session,
  type LiveConnectConfig,
} from '@google/genai'
import { pcDeclarations } from './tools.ts'
import { MODEL, explainError, type JarvisAPI } from '../electron/shared.ts'
import { canRetry, contextFor } from '../electron/features.ts'
export function configuration(memories: string[], handle?: string): LiveConnectConfig {
  return {
    responseModalities: [Modality.AUDIO],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    speechConfig: {
      languageCode: 'pt-BR',
      voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } },
    },
    realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 650 } },
    contextWindowCompression: { slidingWindow: {} },
    sessionResumption: handle ? { handle } : {},
    systemInstruction: contextFor(memories),
    tools: [
      { googleSearch: {} },
      {
        functionDeclarations: [
          ...pcDeclarations,
          {
            name: 'estado_visao',
            description:
              'Consulte antes de explicar a tela. Informa se há uma imagem recente compartilhada.',
          },
          {
            name: 'desenhar_fluxo',
            description:
              'Exiba um diagrama de fluxo somente quando Douglas pedir uma explicação visual.',
            parameters: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: 'Título curto' },
                steps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'De 2 a 6 etapas de até 55 caracteres cada',
                },
              },
              required: ['title', 'steps'],
            },
          },
        ],
      },
    ],
  }
}
type Hooks = {
  message: (m: LiveServerMessage) => void
  pause: () => void
  connected: (resumed: boolean, fresh: boolean) => void
  failed: (message: string) => void
}
type Connect = (
  options: Parameters<GoogleGenAI['live']['connect']>[0],
  token: string,
) => Promise<Session>
const connect: Connect = (options, token) =>
  new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1beta' } }).live.connect(options)
export class Connection {
  session?: Session
  private sequence = 0
  private attempts = 0
  private handle?: string
  private established = false
  private deadline?: ReturnType<typeof setTimeout>
  private retry?: ReturnType<typeof setTimeout>
  private refresh?: ReturnType<typeof setTimeout>
  private stable?: ReturnType<typeof setTimeout>
  private api: Pick<JarvisAPI, 'token' | 'memories'>
  private hooks: Hooks
  private dial: Connect
  constructor(api: Pick<JarvisAPI, 'token' | 'memories'>, hooks: Hooks, dial: Connect = connect) {
    this.api = api
    this.hooks = hooks
    this.dial = dial
  }
  close() {
    this.sequence++
    clearTimeout(this.deadline)
    clearTimeout(this.retry)
    clearTimeout(this.stable)
    clearTimeout(this.refresh)
    const previous = this.session
    this.session = undefined
    try {
      previous?.close()
    } catch {}
  }
  reconnect(code = 0, why = '') {
    this.close()
    if (!canRetry(this.attempts, code, why)) {
      this.hooks.failed(explainError(code, why))
      return
    }
    if (this.attempts >= 1) this.handle = undefined
    this.hooks.pause()
    const delay = 800 * 2 ** this.attempts++
    this.retry = setTimeout(() => void this.open(), delay)
  }
  async open() {
    const id = ++this.sequence,
      valid = () => id === this.sequence
    this.deadline = setTimeout(() => {
      if (valid()) this.reconnect(0, 'timeout')
    }, 30000)
    try {
      const [ticket, memories] = await Promise.all([this.api.token(), this.api.memories()])
      if (!valid()) return
      if (!ticket.ok) {
        if (ticket.message.includes('internet') || ticket.message.includes('demorou')) this.reconnect()
        else {
          this.close()
          this.hooks.failed(ticket.message)
        }
        return
      }
      const resume = this.handle
      const queued: LiveServerMessage[] = []
      const receive = (m: LiveServerMessage) => {
        if (!valid()) return
        const update = m.sessionResumptionUpdate
        if (update?.resumable && update.newHandle) this.handle = update.newHandle
        if (m.goAway) {
          clearTimeout(this.refresh)
          const seconds = parseFloat(m.goAway.timeLeft ?? '0')
          this.refresh = setTimeout(
            () => {
              if (valid()) this.reconnect()
            },
            Math.max(0, seconds * 1000 - 3000),
          )
        }
        this.hooks.message(m)
      }
      // SDK 3.12 resolves connect only after receiving setupComplete.
      const live = await this.dial(
        {
          model: MODEL,
          config: configuration(memories, resume),
          callbacks: {
            onmessage: (m) => {
              if (!valid()) return
              if (!this.session) queued.push(m)
              else receive(m)
            },
            onclose: (e) => {
              if (valid()) this.reconnect(e.code, e.reason)
            },
            onerror: () => {
              if (valid() && !this.refresh)
                this.refresh = setTimeout(() => {
                  if (valid()) this.reconnect()
                }, 500)
            },
          },
        },
        ticket.token,
      )
      if (!valid()) {
        live.close()
        return
      }
      clearTimeout(this.deadline)
      this.session = live
      this.stable = setTimeout(() => {
        if (valid()) this.attempts = 0
      }, 15000)
      this.hooks.connected(!!resume, this.established && !resume)
      this.established = true
      for (const msg of queued) receive(msg)
    } catch (e) {
      if (valid()) this.reconnect(0, e instanceof Error ? e.message : '')
    }
  }
}
