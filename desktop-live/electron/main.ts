import { installFeatures } from './windows'
let features: ReturnType<typeof installFeatures>
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  screen,
  session,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { explainError, placeWindow, readEnvKey, type Command, type TokenResult } from './shared'
const smoke =
  (!app.isPackaged || process.env.GITHUB_ACTIONS === 'true') &&
  process.argv.includes('--smoke-test')
if (smoke) app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'jarvis-live-test-')))
app.setName('Jarvis Live')
let win: BrowserWindow | null = null,
  ready = false,
  active = false,
  quitting = false,
  minting = false,
  setupOpen = false
let tokenAbort: AbortController | null = null,
  smokeTimer: ReturnType<typeof setTimeout> | undefined
const size = { width: 340, height: 320 }
const index = path.join(__dirname, '../dist/index.html'),
  url = pathToFileURL(index).href
const dataDir = () => app.getPath('userData')
const posPath = () => path.join(dataDir(), 'position.json')
function trusted(e: IpcMainEvent | IpcMainInvokeEvent) {
  return (
    !!win &&
    e.sender === win.webContents &&
    e.senderFrame === win.webContents.mainFrame &&
    e.senderFrame?.url === url
  )
}
function key() {
  const env = process.env.GEMINI_API_KEY?.trim()
  if (env) return env
  for (const file of [
    path.join(dataDir(), '.env'),
    ...(!app.isPackaged ? [path.join(app.getAppPath(), '.env')] : []),
  ]) {
    try {
      const val = readEnvKey(readFileSync(file, 'utf8'))
      if (val) return val
    } catch {
      /* arquivo opcional */
    }
  }
  return ''
}
function send(command: Command) {
  if (ready && win && !win.isDestroyed()) win.webContents.send('live:command', command)
}
function toggle() {
  if (!win) return
  if (!win.isVisible()) win.showInactive()
  send('toggle')
}
function hideShow() {
  if (!win) return
  if (win.isVisible()) {
    win.hide()
  } else win.showInactive()
}
async function setup() {
  if (setupOpen) return
  features.end()
  setupOpen = true
  try {
    mkdirSync(dataDir(), { recursive: true })
    const example = path.join(dataDir(), '.env.example')
    if (!existsSync(example))
      writeFileSync(example, 'GEMINI_API_KEY=\n', { flag: 'wx', mode: 0o600 })
    const dest = path.join(dataDir(), '.env')
    const response = await dialog.showMessageBox(win!, {
      type: 'info',
      title: 'Configurar Gemini',
      message: 'Configure a chave Gemini sem expô-la à janela.',
      detail:
        'Abra a pasta, copie .env.example para .env (sem .txt) e coloque sua chave depois de GEMINI_API_KEY=. Ou configure a variável GEMINI_API_KEY no Windows.\n\nArquivo: ' +
        dest +
        '\n\nCrie sua chave em aistudio.google.com/apikey. Depois clique na esfera para conversar.',
      buttons: ['Abrir pasta', 'Fechar'],
      defaultId: 0,
      cancelId: 1,
    })
    if (response.response === 0) await shell.openPath(dataDir())
  } finally {
    setupOpen = false
  }
}
async function mint(): Promise<TokenResult> {
  if (smoke || quitting) return { ok: false, message: 'Conexão indisponível no teste.' }
  if (minting) return { ok: false, message: 'A conexão já está sendo preparada.' }
  const secret = key()
  if (!secret)
    return {
      ok: false,
      message: 'Chave Gemini ausente. Clique com o botão direito e escolha Configurar Gemini.',
    }
  minting = true
  const ac = new AbortController()
  tokenAbort = ac
  const t = setTimeout(() => ac.abort(), 15000)
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': secret },
      body: JSON.stringify({ uses: 1 }),
      signal: ac.signal,
    })
    const body = (await r.json()) as { name?: unknown; error?: { message?: string } }
    if (!r.ok || typeof body.name !== 'string' || !body.name)
      return { ok: false, message: explainError(r.status, body.error?.message) }
    return { ok: true, token: body.name }
  } catch (e) {
    return { ok: false, message: explainError(undefined, e instanceof Error ? e.name : '') }
  } finally {
    clearTimeout(t)
    minting = false
    tokenAbort = null
  }
}
function savePosition() {
  if (!win || smoke || quitting) return
  try {
    const { x, y } = win.getBounds()
    writeFileSync(posPath(), JSON.stringify({ x, y }), 'utf8')
  } catch {
    /* posição não crítica */
  }
}
function openOrb() {
  let saved: { x: number; y: number } | undefined
  try {
    saved = JSON.parse(readFileSync(posPath(), 'utf8'))
  } catch {
    /* primeira execução */
  }
  const primary = screen.getPrimaryDisplay().workArea
  const area =
    saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
      ? screen.getDisplayNearestPoint(saved).workArea
      : primary
  win = new BrowserWindow({
    ...size,
    ...placeWindow(area, size, saved),
    show: false,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    thickFrame: false,
    backgroundColor: '#00000000',
    title: 'Jarvis Live',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setMenu(null)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('will-attach-webview', (e) => e.preventDefault())
  win.webContents.on('context-menu', () => {
    if (!win) return
    Menu.buildFromTemplate([
      { label: active ? 'Parar conversa' : 'Iniciar conversa', click: toggle },
      {
        label: features.vision ? 'Desligar visão' : 'Compartilhar tela com Gemini',
        accelerator: 'Control+Alt+V',
        click: () => features.toggleVision(),
      },
      { label: 'Abrir painel', click: () => features.showPanel() },
      { label: 'Configurar Gemini', click: () => void setup() },
      { label: 'Ocultar esfera', click: hideShow },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ]).popup({ window: win })
  })
  win.once('ready-to-show', () => {
    win?.showInactive()
  })
  win.on('move', savePosition)
  win.on('closed', () => {
    win = null
  })
  win.webContents.on('render-process-gone', () => {
    if (smoke) app.exit(1)
    else app.quit()
  })
  win.webContents.on('did-fail-load', () => {
    if (smoke) app.exit(1)
  })
  features = installFeatures(win, url, send, smoke, key)
  void win.loadFile(index)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => win?.showInactive())
  app
    .whenReady()
    .then(() => {
      const permitted = (
        wc: Electron.WebContents | null,
        origin: string,
        permission: string,
        types?: string[],
      ) =>
        !!win &&
        wc === win.webContents &&
        permission === 'media' &&
        origin.startsWith('file://') &&
        wc.getURL() === url &&
        !!types?.length &&
        types.every((t) => t === 'audio')
      session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) =>
        cb(
          permitted(
            wc,
            details.requestingUrl,
            permission,
            'mediaTypes' in details ? details.mediaTypes : undefined,
          ),
        ),
      )
      session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) =>
        permitted(wc, origin, permission, details.mediaType ? [details.mediaType] : undefined),
      )
      ipcMain.handle('live:configured', (e) => trusted(e) && !!key())
      ipcMain.handle('live:token', (e) =>
        trusted(e) ? mint() : { ok: false, message: 'Solicitação inválida.' },
      )
      ipcMain.handle('live:setup', (e) => {
        if (trusted(e)) return setup()
      })
      ipcMain.on('live:active', (e, value) => {
        if (trusted(e) && typeof value === 'boolean') {
          active = value
          features.setActive(value)
        }
      })
      ipcMain.on('live:ready', (e) => {
        if (!trusted(e)) return
        ready = true
        if (smoke) {
          const check = () => {
            if (win?.isVisible() && win.isAlwaysOnTop() && !win.webContents.isLoading()) {
              void features
                .smokeCheck()
                .then(() => {
                  clearTimeout(smokeTimer)
                  console.log('SMOKE OK - esfera, painel, diagrama, persistência e exclusão')
                  app.exit(0)
                })
                .catch((err) => {
                  console.error(err)
                  app.exit(1)
                })
            } else setTimeout(check, 100)
          }
          check()
        }
      })
      openOrb()
      if (smoke) {
        smokeTimer = setTimeout(
          () => {
            console.error('SMOKE: a esfera não ficou pronta.')
            app.exit(1)
          },
          app.isPackaged ? 30000 : 105000,
        )
        return
      }
      const failures = [
        ['Control+Alt+J', toggle],
        ['Control+Alt+H', hideShow],
        ['Control+Alt+P', () => features.end()],
        ['Control+Alt+V', () => features.toggleVision()],
      ] as const
      const unavailable = failures
        .filter(([key, fn]) => !globalShortcut.register(key, fn))
        .map(([key]) => key)
      if (unavailable.length)
        void dialog.showMessageBox({
          type: 'warning',
          title: 'Jarvis Live',
          message: 'Atalho já utilizado: ' + unavailable.join(', '),
          detail: 'Você ainda pode usar o clique e o menu da esfera.',
        })
      screen.on('display-removed', () => {
        if (win) {
          const p = placeWindow(screen.getPrimaryDisplay().workArea, size)
          win.setPosition(p.x, p.y)
        }
      })
    })
    .catch(() => app.exit(1))
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (event) => {
    if (quitting || !features) return
    event.preventDefault()
    void Promise.race([
      features.shutdown(),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]).finally(() => app.quit())
    quitting = true
    tokenAbort?.abort()
    globalShortcut.unregisterAll()
  })
}
