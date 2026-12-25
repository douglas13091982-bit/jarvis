import { GeminiKeys, requestTicket } from './gemini'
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
  safeStorage,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { placeWindow, type Command, type TokenResult } from './shared'
const smoke =
  (!app.isPackaged || process.env.GITHUB_ACTIONS === 'true') &&
  process.argv.includes('--smoke-test')
if (smoke) app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'jarvis-live-test-')))
app.setName('Jarvis Live')
let win: BrowserWindow | null = null,
  ready = false,
  active = false,
  quitting = false,
  minting = false
let tokenAbort: AbortController | null = null,
  smokeTimer: ReturnType<typeof setTimeout> | undefined
const size = { width: 200, height: 200 }
let keys: GeminiKeys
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
  return keys.current()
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
function setup() {
  features.showPanel('settings')
}
async function mint(secret = key()): Promise<TokenResult> {
  if (smoke || quitting) return { ok: false, message: 'Conexão indisponível no teste.' }
  if (minting)
    return { ok: false, message: 'Já existe uma conexão em andamento. Aguarde alguns segundos.' }
  minting = true
  const ac = new AbortController()
  tokenAbort = ac
  const t = setTimeout(() => ac.abort(), 15000)
  try {
    return await requestTicket(secret, ac.signal)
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
        enabled: !features.routing,
        accelerator: 'Control+Alt+V',
        click: () => features.toggleVision(),
      },
      { label: 'Abrir painel', click: () => features.showPanel() },
      { label: 'Configurar voz e IA', accelerator: 'Control+Alt+K', click: setup },
      {
        label: 'Revisar ação pendente',
        click: () => features.showPanel('review'),
        enabled: features.pending,
      },
      { label: 'Ocultar esfera', click: hideShow },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ]).popup({ window: win })
  })
  win.once('ready-to-show', () => {
    win?.showInactive()
  })
  let moved: ReturnType<typeof setTimeout> | undefined
  win.on('move', () => {
    clearTimeout(moved)
    moved = setTimeout(savePosition, 400)
  })
  win.on('closed', () => {
    clearTimeout(moved)
    win = null
  })
  win.webContents.on('render-process-gone', () => {
    if (smoke) app.exit(1)
    else app.quit()
  })
  win.webContents.on('did-fail-load', () => {
    if (smoke) app.exit(1)
  })
  keys = new GeminiKeys(
    dataDir(),
    safeStorage,
    () => (smoke ? '' : process.env.GEMINI_API_KEY || ''),
    app.isPackaged || smoke ? undefined : app.getAppPath(),
  )
  features = installFeatures(win, url, send, smoke, keys, mint)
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
        trusted(e) && !features.routing ? mint() : { ok: false, message: 'Solicitação inválida.' },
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
          app.isPackaged ? 105000 : 105000,
        )
        return
      }
      const failures = [
        ['Control+Alt+J', toggle],
        ['Control+Alt+K', setup],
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
