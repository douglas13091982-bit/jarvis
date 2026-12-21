import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { LiveController, initial } from './live'
import type { JarvisAPI } from '../electron/shared'
import './style.css'
declare global {
  interface Window {
    jarvisLive: JarvisAPI
  }
}
import { defaults } from '../electron/desk'
import { Panel, Card } from './panel'
const text = {
  idle: 'Em espera',
  connecting: 'Conectando',
  listening: 'Ouvindo',
  speaking: 'Falando',
  error: 'Atenção',
}
function App() {
  const [prefs, setPrefs] = useState(defaults)
  const [view, setView] = useState(initial)
  const [action, setAction] = useState<import('../electron/controls').ActionUpdate>({
    current: '',
    pending: null,
  })
  const controller = useRef<LiveController | null>(null)
  useEffect(() => {
    if (!window.jarvisLive) return
    const c = new LiveController(window.jarvisLive, setView)
    controller.current = c
    void window.jarvisLive.prefs().then(setPrefs)
    const appearance = window.jarvisLive.appearance(setPrefs)
    const notices = window.jarvisLive.notify((n) => c.announcer.add(n))
    const unsubscribe = window.jarvisLive.actions((update) => {
      c.action(update)
      setAction(update)
    })
    const off = window.jarvisLive.subscribe((cmd) => {
      if (cmd === 'toggle') c.toggle()
      if (cmd === 'vision' || cmd === 'blind') c.vision(cmd === 'vision')
      if (cmd === 'stop') c.stop()
    })
    window.jarvisLive.ready()
    return () => {
      off()
      unsubscribe()
      appearance()
      notices()
      c.stop()
      controller.current = null
    }
  }, [])
  return (
    <main
      className="flex h-screen flex-col items-center justify-start select-none"
      data-theme={prefs.theme}
      data-size={prefs.size}
      data-state={view.status}
      data-vision={view.vision}
    >
      <div className="drag-zone" title="Arraste para mover a esfera">
        <span />
        <span />
        <span />
      </div>
      <button
        className={'orb ' + view.status}
        aria-label={
          view.status === 'idle' || view.status === 'error'
            ? 'Iniciar conversa por voz'
            : 'Parar conversa por voz'
        }
        title="Clique para conversar · botão direito para menu"
        onClick={() => controller.current?.toggle()}
        style={{ '--level': view.level } as React.CSSProperties}
      >
        <div className="halo" />
        <div className="orbit orbit-1" />
        <div className="orbit orbit-2" />
        <div className="orbit orbit-3" />
        <div className="sphere">
          <div className="surface" />
          <div className="light" />
        </div>
        <div className="outer" />
        <i className="satellite s1" />
        <i className="satellite s2" />
      </button>
      <div className="strip">
        <div className="status" role="status">
          <i />
          {text[view.status]}
          {view.vision === 'on'
            ? ' · Tela com Gemini'
            : view.vision === 'waiting'
              ? ' · Visão em espera'
              : ''}
        </div>
        <button className="panel-open" onClick={() => window.jarvisLive.panel(view.sources > 0)}>
          {view.sources ? view.sources + ' fonte' + (view.sources === 1 ? '' : 's') : 'Painel'}
        </button>
      </div>
      <section className="caption" aria-live="polite">
        {action.pending ? (
          <div className="approve">
            <div>{action.pending.label}</div>
            <div>
              <button onClick={() => void window.jarvisLive.answer(action.pending!.id, 'não')}>
                Cancelar
              </button>
              <button onClick={() => void window.jarvisLive.answer(action.pending!.id, 'confirmo')}>
                Confirmar
              </button>
            </div>
          </div>
        ) : (
          <>
            {view.notice && <small className="notice">{view.notice}</small>}
            {view.message ? (
              <p className={view.status === 'error' ? 'error-text' : ''}>{view.message}</p>
            ) : view.user || view.assistant ? (
              <>
                {view.user && (
                  <p>
                    <b>Você</b> {view.user.slice(-105)}
                  </p>
                )}
                {view.assistant && (
                  <p>
                    <b>Jarvis</b> {view.assistant.slice(-135)}
                  </p>
                )}
              </>
            ) : (
              <p className="help">
                {view.status === 'idle' ? 'Clique na esfera ou Ctrl + Alt + J' : 'Fale comigo'}
              </p>
            )}
            {view.status === 'error' && (
              <button className="setup" onClick={() => void window.jarvisLive.setup()}>
                Configurar Gemini
              </button>
            )}
            {action.current &&
              (view.status !== 'idle' || action.current.includes('Claude Code')) && (
                <div className="action-line" title={action.current}>
                  {action.current}
                </div>
              )}
          </>
        )}
      </section>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(
  location.hash === '#panel' ? <Panel /> : location.hash === '#card' ? <Card /> : <App />,
)
