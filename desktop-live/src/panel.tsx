import { tabs } from '../electron/desk'
import { DeskPanel } from './desk'
import { useEffect, useState } from 'react'
import type { Diagram, Snapshot } from '../electron/features'
const api = window.jarvisLive
const date = (at: number) =>
  new Date(at).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
export function Panel() {
  const [caption, setCaption] = useState<import('../electron/shared').Caption>()
  const [book, setBook] = useState<Snapshot>()
  const [tab, setTab] = useState<
    'Memória' | 'Histórico' | 'Fontes' | 'Ações' | (typeof tabs)[number]
  >('Memória')
  const [query, filter] = useState('')
  const [pending, confirm] = useState('')
  const [error, warn] = useState('')
  useEffect(() => {
    const load = () =>
      void api
        .snapshot()
        .then(setBook)
        .catch(() => warn('Falha ao ler o painel.'))
    const off = api.subscribe((cmd) => {
      if (cmd === 'refresh') load()
      if (cmd === 'settings') select('Ajustes')
      if (cmd === 'review') select('Ações')
      if (cmd === 'sources') select('Fontes')
    })
    const unsub = api.onCaption(setCaption)
    load()
    api.ready()
    return () => {
      unsub()
      off()
    }
  }, [])
  function select(name: typeof tab) {
    setTab(name)
    filter('')
    confirm('')
    warn('')
  }
  function match(s: string) {
    return s.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR').trim())
  }
  const live = caption ?? book?.caption
  const approval = book?.control.pending
  const memories = book?.memories.filter((m) => match(m.text)) ?? []
  const turns =
    book?.history.filter(
      (t) =>
        (tab !== 'Fontes' || t.sources.length) &&
        match([t.user, t.assistant, ...t.sources.map((s) => s.title)].join(' ')),
    ) ?? []
  async function remove(id: string) {
    if (pending !== id) {
      confirm(id)
      return
    }
    const ok = await (id === 'all' ? api.clear() : api.forget(id)).catch(() => false)
    confirm('')
    warn(
      !ok
        ? 'Não foi possível excluir.'
        : id !== 'all' && book?.active
          ? 'Memória removida. A conversa atual ainda pode conter esse dado.'
          : '',
    )
  }
  const action = (id: string, label: string) => (
    <span className="actions">
      {pending === id && <button onClick={() => confirm('')}>Cancelar</button>}
      <button className="erase" onClick={() => void remove(id)}>
        {pending === id ? 'Confirmar exclusão' : label}
      </button>
    </span>
  )
  return (
    <main className="panel">
      <header>
        <strong>
          <span className="mark" />
          Jarvis Live
        </strong>
        <div className="state">
          <button className="config-link" onClick={() => select('Ajustes')}>
            {book?.router.enabled ? 'Ollama' : 'Voz e IA'}
          </button>
          <i className={book?.active ? 'ok' : ''} />
          {book?.active ? 'Voz ligada' : 'Em espera'}
          <span>·</span>
          {book?.vision ? 'Visão solicitada' : 'Visão desligada'}
        </div>
      </header>
      <nav>
        {(['Memória', 'Histórico', 'Fontes', 'Ações', ...tabs] as const).map((t) => (
          <button aria-pressed={tab === t} key={t} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </nav>
      {approval && (
        <div className="pending review" role="alert">
          <span>{approval.label}</span>
          <button onClick={() => void api.answer(approval.id, 'não')}>Cancelar</button>
          <button className="accept" onClick={() => void api.answer(approval.id, 'confirmo')}>
            Confirmar
          </button>
        </div>
      )}
      {live?.error && (
        <p className="alert live-error" role="alert">
          {live.message}
        </p>
      )}
      {tab === 'Histórico' &&
        live &&
        !live.error &&
        (live.user || live.assistant || live.message || live.notice) && (
          <div className="live-text" aria-live="polite">
            {live.user && (
              <p>
                <b>Você</b> {live.user}
              </p>
            )}
            {live.assistant && (
              <p>
                <b>Jarvis</b> {live.assistant}
              </p>
            )}
            {live.message || live.notice}
          </div>
        )}
      {tabs.some((t) => t === tab) ? (
        book && (
          <DeskPanel
            key={tab}
            desk={book.desk}
            router={book.router}
            keyStatus={book.keyStatus}
            busy={book.active || book.vision}
            tab={tab as (typeof tabs)[number]}
          />
        )
      ) : tab === 'Ações' ? (
        <Actions book={book} />
      ) : (
        <>
          <div className="filter">
            <input
              value={query}
              onChange={(e) => filter(e.target.value)}
              aria-label="Filtrar"
              placeholder={'Buscar em ' + tab.toLowerCase() + '…'}
            />
            {tab === 'Histórico' && !!book?.history.length && action('all', 'Limpar histórico')}
          </div>
          {book && !book.available && (
            <p className="alert">
              Armazenamento protegido indisponível. Não foi possível carregar ou salvar dados.
            </p>
          )}
          {error && (
            <p className="alert" role="status">
              {error}
            </p>
          )}
          <section className="list">
            {tab === 'Memória'
              ? memories.map((m) => (
                  <article key={m.id} className="memory">
                    <div>
                      <p>{m.text}</p>
                      <time>{date(m.at)}</time>
                    </div>
                    {action(m.id, 'Apagar')}
                  </article>
                ))
              : turns.map((t, i) => (
                  <article key={t.at + '-' + i}>
                    <time>{date(t.at)}</time>
                    {t.user && (
                      <p>
                        <b>Você</b>
                        {t.user}
                      </p>
                    )}
                    {tab === 'Histórico' && t.assistant && (
                      <p>
                        <b>Jarvis</b>
                        {t.assistant}
                      </p>
                    )}
                    {t.sources.map((s) => (
                      <button
                        className="link"
                        title={s.url}
                        key={s.url}
                        onClick={() =>
                          void api.openSource(s.url).then((ok) => {
                            if (!ok) warn('Não foi possível abrir a fonte.')
                          })
                        }
                      >
                        {s.title} ↗
                      </button>
                    ))}
                  </article>
                ))}
            {book && !(tab === 'Memória' ? memories.length : turns.length) && (
              <div className="empty">
                <strong>
                  {query
                    ? 'Nenhum resultado'
                    : tab === 'Memória'
                      ? 'O que quer que eu lembre?'
                      : tab === 'Fontes'
                        ? 'Nenhuma fonte registrada'
                        : 'Sem conversas salvas'}
                </strong>
                <p>
                  {query
                    ? 'Tente outro termo.'
                    : tab === 'Memória'
                      ? 'Diga “Jarvis, lembra que eu prefiro respostas curtas”.'
                      : tab === 'Fontes'
                        ? 'Os links aparecem quando a pesquisa do Google retorna fontes.'
                        : 'As transcrições das conversas aparecem aqui.'}
                </p>
              </div>
            )}
          </section>
          <footer>
            {tab === 'Memória'
              ? 'As memórias entram nas próximas conversas com o Gemini. Apagá-las preserva o histórico.'
              : tab === 'Histórico'
                ? 'Até 150 interações locais. Limpar o histórico preserva as memórias.'
                : 'Os links abrem no navegador padrão. Limpar o histórico remove essas fontes.'}
          </footer>
        </>
      )}
    </main>
  )
}
function lines(s: string) {
  if (s.length <= 30) return [s]
  const pos = s.lastIndexOf(' ', 30)
  const cut = pos < 22 ? 28 : pos
  return [s.slice(0, cut), s.slice(cut).trim()]
}
export function Card() {
  const [data, setData] = useState<Diagram | null>(null)
  useEffect(() => {
    void api.diagram().then(setData)
  }, [])
  return (
    <button className="diagram" onClick={() => api.dismiss()} title="Clique para fechar">
      {data && (
        <>
          <h1>{data.title}</h1>
          <svg
            width="100%"
            height="300"
            viewBox={'0 0 320 ' + (data.steps.length * 51 - 11)}
            aria-label={data.title}
          >
            {data.steps.map((s, i) => (
              <g key={i} transform={'translate(0 ' + i * 51 + ')'}>
                <rect
                  width="318"
                  x="1"
                  y="1"
                  height="38"
                  rx="10"
                  fill={i === 0 ? '#124854' : '#112634'}
                  stroke="#337382"
                />
                {lines(s).map((line, j) => (
                  <text
                    key={j}
                    x="160"
                    y={(lines(s).length === 1 ? 24 : 17) + j * 14}
                    fill="#d8f6ff"
                    fontSize="12"
                    textAnchor="middle"
                  >
                    {line}
                  </text>
                ))}
                {i < data.steps.length - 1 && (
                  <path
                    d="M160 39v11m-4-5 4 5 4-5"
                    fill="none"
                    stroke="#63dddb"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            ))}
          </svg>
          <small>Clique para fechar</small>
        </>
      )}
    </button>
  )
}

function Actions({ book }: { book?: Snapshot }) {
  const [windows, setWindows] = useState<{ id: string; title: string }[]>([])
  const [message, setMessage] = useState('')
  const control = book?.control
  const enabled = !!control?.enabled
  async function open() {
    setMessage('Abrindo o Chrome…')
    try {
      setMessage(
        (await api.chrome())
          ? 'Chrome aberto. Faça login pessoalmente.'
          : 'Falha ao abrir. Confira os detalhes abaixo.',
      )
    } catch {
      setMessage('O Chrome não respondeu.')
    }
  }
  async function refresh() {
    try {
      const list = await api.windows()
      setWindows(list)
      setMessage(
        list.length ? 'Escolha a janela que deseja operar.' : 'Não há janelas disponíveis.',
      )
    } catch {
      setMessage('Não consegui listar as janelas.')
    }
  }
  return (
    <>
      <div className="pc-box">
        <div className="pc-bar">
          <div>
            <strong>Controle do computador</strong>
            <p>
              {enabled
                ? 'Ativo nesta sessão de voz. Ctrl + Alt + P interrompe a sessão.'
                : book?.active
                  ? 'Permite ações no PC durante a sessão. No modo Ollama, somente abrir aplicativos básicos.'
                  : 'Inicie a voz com Ctrl + Alt + J para permitir o controle.'}
            </p>
          </div>
          <button
            className={enabled ? 'cut' : 'primary'}
            disabled={!book?.active}
            onClick={() => {
              setMessage('')
              setWindows([])
              void api.control(!enabled)
            }}
          >
            {enabled ? 'Desativar' : 'Permitir controle'}
          </button>
        </div>
        <div className="pc-tools">
          <button onClick={() => void open()}>Abrir o Chrome do Jarvis ↗</button>
          <button disabled={!enabled} onClick={() => void refresh()}>
            Listar janelas
          </button>
          <button onClick={() => void api.manage('folder', { kind: 'projects' }).then(setMessage)}>
            Abrir projetos
          </button>
          {book?.desk?.building && (
            <button className="cut" onClick={() => void api.stopProject()}>
              Parar projeto
            </button>
          )}
          {enabled && windows.length > 0 && (
            <select
              aria-label="Janela autorizada"
              defaultValue=""
              onChange={(e) =>
                void api
                  .choose(e.target.value)
                  .then((ok) => setMessage(ok ? 'Janela selecionada.' : 'Seleção removida.'))
              }
            >
              <option value="">Selecione uma janela</option>
              {windows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.title}
                </option>
              ))}
            </select>
          )}
        </div>
        {control?.selected && <p>Janela escolhida · {control.selected}</p>}
        {message && <p role="status">{message}</p>}
      </div>
      <section className="list action-log">
        {control?.events.length ? (
          control.events.map((e, i) => (
            <article key={i}>
              <i data-kind={e.status} />
              <p>{e.label}</p>
              <time>{date(e.at)}</time>
            </article>
          ))
        ) : (
          <div className="empty">
            <strong>Nenhuma ação registrada</strong>
            <p>Experimente pedir “Jarvis, abra a pasta Downloads”.</p>
          </div>
        )}
      </section>
      <footer>
        O operador visual usa o monitor principal com a visão ligada e pode gerar cobrança adicional
        no Gemini. Revise cada ação antes de confirmar.
      </footer>
    </>
  )
}
