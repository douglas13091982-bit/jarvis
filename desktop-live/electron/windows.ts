import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  powerMonitor,
  safeStorage,
  screen,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron'
import path from 'node:path'
import { diagramOf, selectPrimary, type Diagram } from './features'
import { installAutomation } from './automation'
import { Notebook } from './journal'
import type { Command } from './shared'
type Event = IpcMainEvent | IpcMainInvokeEvent
export function installFeatures(
  orb: BrowserWindow,
  url: string,
  send: (command: Command) => void,
  smoke: boolean,
  key: () => string,
) {
  const book = new Notebook(app.getPath('userData'), safeStorage)
  let panel: BrowserWindow | null = null,
    card: BrowserWindow | null = null,
    drawing: Diagram | null = null
  let primaryId = 0,
    active = false,
    vision = false,
    epoch = 0,
    busy = false,
    last = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined
  const origin = (e: Event, w: BrowserWindow | null, hash = '') =>
    !!w &&
    !w.isDestroyed() &&
    e.sender === w.webContents &&
    e.senderFrame === w.webContents.mainFrame &&
    e.senderFrame?.url === url + hash
  const fromOrb = (e: Event) => origin(e, orb)
  const fromPanel = (e: Event) => origin(e, panel, '#panel')
  function refresh() {
    panel?.webContents.send('live:command', 'refresh')
  }
  const automation = installAutomation({
    orb,
    smoke,
    key,
    fromOrb,
    fromPanel,
    refresh,
    voice: () => active,
    vision: () => vision && active && orb.isVisible() && screen.getPrimaryDisplay().id === primaryId,
  })
  function dismiss() {
    clearTimeout(timer)
    card?.destroy()
    card = null
    drawing = null
  }
  function disable() {
    automation.stopVisual()
    vision = false
    epoch++
    refresh()
  }
  function end() {
    automation.reset()
    disable()
    dismiss()
    send('stop')
  }
  function toggleVision() {
    if (!orb.isVisible()) orb.showInactive()
    if (vision) {
      disable()
      send('blind')
      return
    }
    primaryId = screen.getPrimaryDisplay().id
    vision = true
    epoch++
    send('vision')
    refresh()
  }
  function aux(kind: 'panel' | 'card') {
    const isCard = kind === 'card'
    const b = orb.getBounds(),
      a = screen.getDisplayMatching(b).workArea
    const width = 366,
      height = 398
    const x = Math.min(
      a.x + a.width - width,
      Math.max(a.x, b.x - a.x >= width + 6 ? b.x - width - 6 : b.x + b.width + 6),
    )
    const y = Math.max(a.y, Math.min(b.y, a.y + a.height - height))
    const w = new BrowserWindow({
      show: false,
      title: isCard ? 'Jarvis • Diagrama' : 'Jarvis Live • Painel',
      backgroundColor: '#09121b',
      autoHideMenuBar: true,
      ...(isCard
        ? { x, y, width, height, alwaysOnTop: true, frame: false, resizable: false, skipTaskbar: true }
        : { width: 850, height: 655, minWidth: 550, minHeight: 440 }),
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    w.setMenu(null)
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    w.webContents.on('will-navigate', (e) => e.preventDefault())
    w.webContents.on('will-attach-webview', (e) => e.preventDefault())
    w.once('ready-to-show', () => {
      if (isCard) w.showInactive()
      else w.show()
    })
    w.on('closed', () => {
      if (panel === w) panel = null
      if (card === w) card = null
    })
    void w.loadURL(url + '#' + kind).catch(() => {
      if (!w.isDestroyed()) w.destroy()
    })
    return w
  }
  function showPanel(sources = false) {
    if (!panel) panel = aux('panel')
    else {
      if (panel.isMinimized()) panel.restore()
      panel.show()
      panel.focus()
    }
    if (sources) {
      const go = () => panel?.webContents.send('live:command', 'sources')
      if (panel.webContents.isLoading()) panel.webContents.once('did-finish-load', go)
      else go()
    }
  }
  function showDiagram(input: unknown) {
    const d = diagramOf(input)
    if (!d) return false
    dismiss()
    drawing = d
    card = aux('card')
    timer = setTimeout(dismiss, 30000)
    return true
  }
  ipcMain.on('book:panel', (e, openSources) => {
    if (fromOrb(e)) showPanel(openSources === true)
  })
  ipcMain.handle('book:read', (e) =>
    fromPanel(e)
      ? { ...book.data, active, vision, available: book.available, control: automation.snapshot() }
      : null,
  )
  ipcMain.handle('book:memories', (e) =>
    fromOrb(e) && book.available ? book.data.memories.map((m) => m.text) : [],
  )
  ipcMain.handle('book:record', (e, t, complete) => {
    if (!fromOrb(e)) return 'error'
    const result = book.record(t, complete === true)
    refresh()
    return result
  })
  ipcMain.handle('book:forget', (e, id) => {
    if (!fromPanel(e) || typeof id !== 'string') return false
    const ok = book.forget(id)
    refresh()
    return ok
  })
  ipcMain.handle('book:clear', (e) => {
    if (!fromPanel(e)) return false
    const ok = book.clear()
    refresh()
    return ok
  })
  ipcMain.handle('book:source', async (e, uri) => {
    if (
      !fromPanel(e) ||
      typeof uri !== 'string' ||
      !uri.startsWith('https://') ||
      !book.data.history.some((t) => t.sources.some((s) => s.url === uri))
    )
      return false
    try {
      await shell.openExternal(uri)
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle('book:draw', (e, d) => fromOrb(e) && active && orb.isVisible() && showDiagram(d))
  ipcMain.handle('book:diagram', (e) => (origin(e, card, '#card') ? drawing : null))
  ipcMain.on('book:dismiss', (e) => {
    if (origin(e, card, '#card')) dismiss()
  })
  ipcMain.handle('vision:set', (e, value) => {
    if (!fromOrb(e)) return 0
    if (value !== true) disable()
    return vision && active && orb.isVisible() ? epoch : 0
  })
  ipcMain.handle('vision:frame', async (e, generation) => {
    const allowed = () =>
      !smoke && fromOrb(e) && vision && active && orb.isVisible() && generation === epoch
    if (!allowed() || busy || performance.now() - last < 1000) return null
    busy = true
    last = performance.now()
    try {
      const id = primaryId
      if (screen.getPrimaryDisplay().id !== id) {
        disable()
        send('blind')
        return null
      }
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1440, height: 900 },
      })
      if (!allowed() || screen.getPrimaryDisplay().id !== id) return null
      const src = selectPrimary(sources, id, screen.getAllDisplays().length)
      if (!src || src.thumbnail.isEmpty()) return null
      return src.thumbnail.toJPEG(77).toString('base64')
    } catch {
      return null
    } finally {
      busy = false
    }
  })
  orb.on('hide', end)
  orb.on('closed', () => {
    dismiss()
    panel?.destroy()
  })
  powerMonitor.on('lock-screen', end)
  powerMonitor.on('suspend', end)
  screen.on('display-removed', () => {
    disable()
    send('blind')
  })
  screen.on('display-added', () => {
    disable()
    send('blind')
  })
  return {
    shutdown: automation.close,
    showPanel,
    toggleVision,
    end,
    get vision() {
      return vision
    },
    setActive(value: boolean) {
      active = value
      if (!value) {
        automation.reset()
        disable()
        dismiss()
      }
      refresh()
    },
    async smokeCheck() {
      if (!smoke) return
      const result = book.record(
        { user: 'Lembra que eu gosto de trilhas.', assistant: 'Certo.', sources: [] },
        true,
      )
      if (
        result !== 'saved' ||
        new Notebook(app.getPath('userData'), safeStorage).data.memories.length !== 1
      )
        throw Error('storage')
      showPanel()
      showDiagram({ title: 'Teste local', steps: ['Entrada', 'Saída'] })
      for (let i = 0; i < 80; i++) {
        if (
          panel?.isVisible() &&
          card?.isVisible() &&
          !panel.webContents.isLoading() &&
          !card.webContents.isLoading()
        ) {
          const ok = await panel.webContents.executeJavaScript(
            "document.body.innerText.includes('trilhas')",
          )
          const rendered = await card.webContents.executeJavaScript(
            "!!document.querySelector('svg') && document.body.innerText.includes('Teste local')",
          )
          if (ok && rendered && book.forget(book.data.memories[0].id) && book.clear()) return
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      throw Error('panel/card')
    },
  }
}
