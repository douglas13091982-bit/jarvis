import { useEffect, useRef, useState } from 'react'
import type { KeyStatus } from '../electron/shared'
import { probe } from './probe'
const api = window.jarvisLive
export function GeminiSettings({
  status,
  busy,
  voice,
}: {
  status: KeyStatus
  busy: boolean
  voice: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [testing, wait] = useState(false)
  const [typed, filled] = useState(false)
  const [remove, ask] = useState(false)
  const [result, report] = useState<{ ok: boolean; message: string }>()
  useEffect(() => {
    if (busy) {
      if (input.current) input.current.value = ''
      filled(false)
      ask(false)
    }
  }, [busy])
  async function submit() {
    if (testing || busy) return
    wait(true)
    ask(false)
    report(undefined)
    const value = input.current?.value.trim() || ''
    if (input.current) input.current.value = ''
    filled(false)
    try {
      report(await probe(api, value, voice))
    } catch {
      report({ ok: false, message: 'Falha ao testar a conexão. A chave anterior foi mantida.' })
    } finally {
      wait(false)
    }
  }
  async function erase() {
    wait(true)
    ask(false)
    const ok = await api.removeKey().catch(() => false)
    report({
      ok,
      message: ok
        ? 'Chave removida do painel. Se houver uma chave antiga, ela volta a valer.'
        : 'Não foi possível remover a chave.',
    })
    wait(false)
  }
  return (
    <article className="gemini">
      <div className="key-heading">
        <h2>Gemini Live</h2>
        <small>{status.source}</small>
      </div>
      <p>Cole a chave do Google AI Studio. O teste abre uma conexão sem usar o microfone.</p>
      <form
        className="key-entry"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <input
          type="password"
          ref={input}
          autoComplete="new-password"
          spellCheck={false}
          autoCapitalize="none"
          maxLength={800}
          disabled={testing || busy}
          aria-label="Chave da API Gemini"
          placeholder={
            status.configured ? 'Cole aqui para trocar a chave' : 'Cole a chave da API Gemini'
          }
          onChange={(e) => {
            filled(!!e.currentTarget.value.trim())
            report(undefined)
            ask(false)
          }}
        />
        <button type="submit" disabled={testing || busy || (!typed && !status.configured)}>
          {testing
            ? 'Conectando…'
            : typed || !status.configured
              ? 'Testar e salvar'
              : 'Testar chave atual'}
        </button>
      </form>
      {busy ? (
        <p className="key-result">
          Use Ctrl + Alt + P para encerrar a sessão antes de configurar a chave.
        </p>
      ) : (
        result && (
          <p className="key-result" role="status" data-ok={result.ok}>
            {result.message}
          </p>
        )
      )}
      <div className="key-links">
        <button onClick={() => void api.aiStudio()}>Abrir Google AI Studio ↗</button>
        {status.saved && !typed && (
          <>
            {remove && <button onClick={() => ask(false)}>Cancelar</button>}
            <button
              className="remove-key"
              disabled={testing || busy}
              onClick={() => (remove ? void erase() : ask(true))}
            >
              {remove ? 'Confirmar remoção' : 'Remover chave'}
            </button>
          </>
        )}
      </div>
    </article>
  )
}
