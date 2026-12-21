import { useRef, useState } from 'react'
import type { RouterState, RouterAction, Result } from '../electron/router'
import type { KeyStatus } from '../electron/shared'
import { GeminiSettings } from './gemini'

export function Provider({
  state,
  busy,
  voice,
  keys,
}: {
  state: RouterState
  busy: boolean
  voice: string
  keys: KeyStatus
}) {
  const [local, select] = useState(state.enabled)
  const [working, wait] = useState(false)
  const [model, setModel] = useState(state.model)
  const [models, setModels] = useState<string[]>([])
  const [result, report] = useState<Result>()
  const [confirm, ask] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  async function run(action: RouterAction) {
    if (working || busy) return
    wait(true)
    ask(false)
    report(undefined)
    try {
      const r = await window.jarvisLive.router(action, model, input.current?.value || '')
      if (r.models) setModels(r.models)
      if (action === 'forget' && r.ok) {
        setModel('Jarvis')
        setModels([])
      }
      if (action !== 'list' && action !== 'open' && input.current) input.current.value = ''
      report(r)
    } catch {
      report({ ok: false, message: 'Não consegui concluir o ajuste. Tente novamente.' })
    } finally {
      wait(false)
    }
  }
  function tab(next: boolean) {
    select(next)
    report(undefined)
    ask(false)
  }
  return (
    <>
      <article className="provider">
        <div className="key-heading">
          <h2>Voz e inteligência artificial</h2>
          <small>
            {state.broken
              ? 'Reconecte o 9Router'
              : state.enabled
                ? 'Em uso · 9Router / ' + state.model
                : 'Em uso · Gemini Live'}
          </small>
        </div>
        <div className="row">
          <button id="router-tab" disabled={working} aria-pressed={local} onClick={() => tab(true)}>
            9Router
          </button>
          <button disabled={working} aria-pressed={!local} onClick={() => tab(false)}>
            Gemini Live
          </button>
        </div>
        {busy && <p>Encerre a conversa com Ctrl + Alt + P para trocar de serviço.</p>}
        {local ? (
          <div className="route-body">
            <p>
              O Whisper transcreve sua fala e o Piper lê a resposta no PC. O 9Router recebe o texto da conversa e escolhe a
              IA conforme o combo. Os provedores podem cobrar pelo uso.
            </p>
            <div className="key-links">
              <button disabled={working || busy} onClick={() => run('open')}>
                Abrir Combos no 9Router ↗
              </button>
              <small>127.0.0.1:20128</small>
            </div>
            <form
              className="route-form"
              onSubmit={(e) => {
                e.preventDefault()
                void run('activate')
              }}
            >
              <label>
                Chave do 9Router
                <input
                  ref={input}
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  disabled={working || busy}
                  maxLength={1024}
                  placeholder={
                    state.protectedKey
                      ? 'Salva no Windows · cole para trocar'
                      : 'Se exigida pelo seu 9Router'
                  }
                />
              </label>
              <label>
                Combo ou modelo
                <input
                  type="text"
                  list="router-models"
                  value={model}
                  disabled={working || busy}
                  maxLength={180}
                  required
                  spellCheck={false}
                  onChange={(e) => {
                    setModel(e.target.value)
                    report(undefined)
                  }}
                />
                <datalist id="router-models">
                  {models.map((id, i) => (
                    <option key={i} value={id} />
                  ))}
                </datalist>
              </label>
              <div className="row">
                <button type="button" disabled={working || busy} onClick={() => run('list')}>
                  Listar modelos
                </button>
                <button className="activate" disabled={working || busy || !model.trim()}>
                  {working ? 'Aguarde…' : 'Testar e ativar'}
                </button>
              </div>
            </form>
            <p>
              O teste envia um pedido curto. Para troca automática, use o nome de um combo com
              Fallback.
            </p>
            <p>
              Neste modo, a voz é Faber (pt-BR). Visão, pesquisa, controle do PC e avisos falados
              ficam no Gemini Live.
            </p>
            {(state.enabled || state.protectedKey) && (
              <div className="key-links">
                {confirm && (
                  <button disabled={working} onClick={() => ask(false)}>
                    Cancelar
                  </button>
                )}
                <button
                  className="remove-key"
                  disabled={working || busy}
                  onClick={() => (confirm ? run('forget') : ask(true))}
                >
                  {confirm ? 'Confirmar remoção e voltar ao Gemini' : 'Remover conexão'}
                </button>
              </div>
            )}
          </div>
        ) : (
          state.enabled && (
            <div className="row">
              <button disabled={working || busy || !keys.configured} onClick={() => run('gemini')}>
                Ativar Gemini Live
              </button>
              <small>Confira a chave abaixo antes de trocar.</small>
            </div>
          )
        )}
        {result && (
          <p role="status" className="route-result" data-ok={result.ok}>
            {result.message}
          </p>
        )}
      </article>
      {!local && <GeminiSettings status={keys} busy={busy} voice={voice} />}
    </>
  )
}
