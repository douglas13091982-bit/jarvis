import { GoogleGenAI } from '@google/genai'
import { configuration } from './connection.ts'
import { MODEL, explainError, type JarvisAPI } from '../electron/shared.ts'
type Dial = (
  token: string,
  voice: string,
  onClose: (code: number, reason: string) => void,
) => Promise<{ close: () => void }>
const dial: Dial = (token, voice, onClose) =>
  new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1beta' } }).live.connect({
    model: MODEL,
    config: configuration([], undefined, { voice, skills: [] }),
    callbacks: { onmessage: () => {}, onclose: (e) => onClose(e.code, e.reason) },
  })
export async function probe(
  api: Pick<JarvisAPI, 'beginKey' | 'finishKey'>,
  value: string,
  voice: string,
  connect: Dial = dial,
) {
  const ticket = await api.beginKey(value)
  if (!ticket.ok) return ticket
  let timer: ReturnType<typeof setTimeout> | undefined
  let problem = ''
  try {
    await Promise.race([
      connect(ticket.token, voice, (code, reason) => {
        problem = explainError(code, reason)
      }).then((session) => session.close()),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 18000)
      }),
    ])
  } catch (e) {
    if (ticket.id) await api.finishKey(ticket.id, false)
    return { ok: false, message: problem || explainError(0, e instanceof Error ? e.message : '') }
  } finally {
    clearTimeout(timer)
  }
  if (!ticket.id) await api.finishKey('', true)
  if (ticket.id && !(await api.finishKey(ticket.id, true)))
    return {
      ok: false,
      message:
        'O Gemini Live conectou, mas a chave não foi salva. Confira a proteção do Windows e tente novamente.',
    }
  return {
    ok: true,
    message: ticket.id
      ? 'Chave salva. O Gemini Live conectou. Clique na esfera para conversar.'
      : 'O Gemini Live aceitou a chave atual. Clique na esfera para conversar.',
  }
}
