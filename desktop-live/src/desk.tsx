import { Provider } from './router'
import { useState } from 'react'
import { themes, voices, sizes, type Desk, type tabs } from '../electron/desk'
const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const colors = ['#66cfff', '#bd98ff', '#6ef4b9', '#ffb845']
export function DeskPanel({
  desk,
  tab,
  keyStatus,
  router,
  busy,
}: {
  desk: Desk
  router: import('../electron/router').RouterState
  keyStatus: import('../electron/shared').KeyStatus
  busy: boolean
  tab: (typeof tabs)[number]
}) {
  const [error, setError] = useState('')
  const [chosen, choose] = useState('')
  const [pending, setPending] = useState('')
  const [hora, time] = useState('09:00')
  const [dias, week] = useState([0, 1, 2, 3, 4, 5, 6])
  const [tarefa, task] = useState('')
  const [adding, add] = useState(false)
  const kind = tab === 'Skills' ? 'skills' : 'notes'
  const files = desk[kind]
  const file = files.find((f) => f.file === chosen) || files[0]
  async function run(action: string, args: Record<string, unknown> = {}) {
    const msg = await window.jarvisLive.manage(action, args).catch(() => 'O Jarvis não respondeu.')
    setError(msg)
    setPending('')
    if (!msg && action === 'add') {
      task('')
      add(false)
    }
  }
  const prefs = desk.prefs
  return (
    <>
      {(desk.warning || error) && (
        <p role="alert" className="alert">
          {error || desk.warning}
        </p>
      )}
      {tab === 'Ajustes' ? (
        <section className="list extras">
          <Provider state={router} keys={keyStatus} busy={busy} voice={prefs.voice} />
          <article className="customize">
            <div className="demo" data-theme={prefs.theme} data-size={prefs.size}>
              <div className="orb" style={{ '--level': 0 } as React.CSSProperties}>
                <div className="halo" />
                <div className="orbit orbit-1" />
                <div className="sphere">
                  <div className="surface" />
                </div>
                <div className="outer" />
              </div>
            </div>
            <div>
              <h2>Aparência da esfera</h2>
              <p>A cor e o tamanho mudam na hora.</p>
              <div className="row">
                {themes.map((theme, i) => (
                  <button
                    key={theme}
                    aria-pressed={prefs.theme === theme}
                    onClick={() => run('prefs', { ...prefs, theme })}
                  >
                    <i style={{ background: colors[i] }} />
                    {theme}
                  </button>
                ))}
              </div>
              <div className="row">
                {sizes.map((size) => (
                  <button
                    key={size}
                    aria-pressed={prefs.size === size}
                    onClick={() => run('prefs', { ...prefs, size })}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
          </article>
          <article className="voice-row">
            <div>
              <h2>Voz do Gemini</h2>
              <p>Vale a partir da próxima conversa.</p>
            </div>
            <select
              aria-label="Voz do Gemini"
              value={prefs.voice}
              onChange={(e) => run('prefs', { ...prefs, voice: e.target.value })}
            >
              {voices.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </article>
        </section>
      ) : tab === 'Rotinas' ? (
        <>
          <div className="desk-head">
            <h2>Avisos por voz</h2>
            <button onClick={() => add(!adding)}>{adding ? 'Cancelar' : '+ Nova rotina'}</button>
          </div>
          <section className="list extras">
            {adding && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void run('add', { hora, dias, tarefa })
                }}
              >
                <div className="row">
                  <input
                    type="time"
                    required
                    aria-label="Horário"
                    value={hora}
                    onChange={(e) => time(e.target.value)}
                  />
                  <input
                    aria-label="Tarefa"
                    placeholder="Ex. Bom dia com previsão e agenda"
                    value={tarefa}
                    required
                    maxLength={500}
                    onChange={(e) => task(e.target.value)}
                  />
                </div>
                <div className="row">
                  {days.map((d, i) => (
                    <button
                      type="button"
                      aria-pressed={dias.includes(i)}
                      key={d}
                      onClick={() =>
                        week(dias.includes(i) ? dias.filter((n) => n !== i) : [...dias, i])
                      }
                    >
                      {d}
                    </button>
                  ))}
                  <button className="save" disabled={!dias.length || !tarefa.trim()}>
                    Salvar rotina
                  </button>
                </div>
              </form>
            )}
            {desk.routines.map((r) => (
              <article className="routine" key={r.id}>
                <div>
                  <strong>{r.quando.hora}</strong>
                  <span>{r.ativa ? 'Ativa' : 'Pausada'}</span>
                </div>
                <div>
                  <h2>{r.tarefa}</h2>
                  <p>
                    {r.quando.dias.length === 7
                      ? 'Todos os dias'
                      : r.quando.dias.map((d) => days[d]).join(' · ')}
                  </p>
                  <div className="row">
                    <button onClick={() => run('test', { id: r.id })}>Testar agora</button>
                    <button onClick={() => run(r.ativa ? 'pause' : 'resume', { id: r.id })}>
                      {r.ativa ? 'Pausar' : 'Retomar'}
                    </button>
                    {pending === r.id && <button onClick={() => setPending('')}>Cancelar</button>}
                    <button
                      className="erase"
                      onClick={() =>
                        pending === r.id ? run('delete', { id: r.id }) : setPending(r.id)
                      }
                    >
                      {pending === r.id ? 'Confirmar exclusão' : 'Apagar'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {!adding && !desk.routines.length && (
              <div className="empty">
                <strong>Qual é o primeiro aviso do dia?</strong>
                <p>Diga “Jarvis, todo dia às nove, fale a previsão e os meus compromissos”.</p>
              </div>
            )}
          </section>
          <footer>
            Horário do Windows · O Jarvis precisa estar aberto e o PC desbloqueado. Os avisos usam o
            Gemini e as notas relacionadas.
          </footer>
        </>
      ) : (
        <>
          <div className="desk-head">
            <h2>
              {files.length} {files.length === 1 ? 'arquivo' : 'arquivos'}
            </h2>
            <button onClick={() => run('reload')}>Atualizar</button>
            <button onClick={() => run('folder', { kind })}>Abrir pasta</button>
          </div>
          <section className="files">
            <aside>
              {files.map((f) => (
                <button key={f.file} aria-pressed={file === f} onClick={() => choose(f.file)}>
                  {f.title}
                  <small>{f.file}</small>
                </button>
              ))}
            </aside>
            <div>
              {file ? (
                <>
                  <h2>{file.title}</h2>
                  <pre>{kind === 'skills' ? file.body.replace(/^# .*\r?\n/, '') : file.body}</pre>
                </>
              ) : (
                <p>Adicione um arquivo .md na pasta e clique em Atualizar.</p>
              )}
            </div>
          </section>
          <footer>
            {kind === 'skills'
              ? 'O Jarvis lê as instruções quando o assunto pede. Use apenas arquivos de confiança.'
              : 'Edite os arquivos Markdown na pasta ou peça uma alteração por voz. Evite guardar senhas.'}
          </footer>
        </>
      )}
    </>
  )
}
