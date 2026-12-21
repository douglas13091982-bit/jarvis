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
function App() {
  const [prefs, setPrefs] = useState(defaults)
  const [view, setView] = useState(initial)
  const [action, setAction] = useState<import('../electron/controls').ActionUpdate>({
    current: '',
    pending: null,
  })
  useEffect(() => {
    const { user, assistant, message, notice, status } = view
    window.jarvisLive?.caption({ user, assistant, message, notice, error: status === 'error' })
  }, [view.user, view.assistant, view.message, view.notice, view.status])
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
      if (cmd === 'cleared') c.clearError()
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
      className="orb-only"
      data-pending={!!action.pending}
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
        title={
          action.pending
            ? 'Confirmação pendente · botão direito para revisar'
            : view.status === 'error'
              ? 'Verifique o painel · Ctrl + Alt + K'
              : 'Clique para conversar · botão direito para menu'
        }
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
    </main>
  )
}
createRoot(document.getElementById('root')!).render(
  location.hash === '#panel' ? <Panel /> : location.hash === '#card' ? <Card /> : <App />,
)
