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
import { Organizer } from './organizer'
import { Refusal } from './policy'
import type { Notice, Preferences, Routine } from './desk'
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
  const desk = new Organizer(app.getPath('userData'))
  let locked = false,
    suspended = false,
    closed = false,
    testNotice = ''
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
    desk,
    smoke,
    key,
    fromOrb,
    fromPanel,
    refresh,
    voice: () => active,
    vision: () =>
      vision && active && orb.isVisible() && screen.getPrimaryDisplay().id === primaryId,
  })
  function announce(n: Notice) {
    if (locked || suspended || closed || orb.isDestroyed()) return
    if (!orb.isVisible()) orb.showInactive()
    if (smoke) {
      testNotice = n.label
      return
    }
    book.record({ user: '', assistant: n.label, sources: [] }, false)
    orb.webContents.send('desk:notify', n)
    refresh()
  }
  function fire(r: Routine) {
    const n = desk.notice(r)
    automation.log(n.label, 'work')
    announce(n)
  }
  function tick() {
    if (locked || suspended || closed) return
    try {
      for (const r of desk.due(new Date())) fire(r)
    } catch {
      automation.log('Não consegui processar a rotina. Confira a pasta de dados.', 'error')
    }
  }
  const clock = setInterval(tick, smoke ? 500 : 10000)
  if (!smoke) orb.webContents.once('did-finish-load', tick)
  ipcMain.handle('desk:profile', (e) => (fromOrb(e) ? desk.profile() : null))
  ipcMain.handle('desk:prefs', (e) => (fromOrb(e) ? desk.snapshot().prefs : null))
  ipcMain.handle('desk:manage', async (e, action, a) => {
    if (!fromPanel(e) || !a || typeof a !== 'object') return 'Acesso indisponível.'
    try {
      if (action === 'folder') {
        if (smoke || (await shell.openPath(desk.dir(a.kind)))) return 'Falha ao abrir a pasta.'
      } else if (action === 'prefs') {
        desk.set(a as Preferences)
        orb.webContents.send('desk:appearance', desk.snapshot().prefs)
      } else if (action === 'add') desk.add(a.hora, a.dias, a.tarefa)
      else if (action === 'test') fire(desk.get(a.id))
      else if (action !== 'reload') desk.change(a.id, action)
      refresh()
      return ''
    } catch (err) {
      return err instanceof Refusal ? err.message : 'Não consegui salvar. Confira a pasta de dados.'
    }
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
        ? {
            x,
            y,
            width,
            height,
            alwaysOnTop: true,
            frame: false,
            resizable: false,
            skipTaskbar: true,
          }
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
      ? {
          ...book.data,
          desk: desk.snapshot(),
          active,
          vision,
          available: book.available,
          control: automation.snapshot(),
        }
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
  powerMonitor.on('lock-screen', () => {
    locked = true
    end()
  })
  powerMonitor.on('unlock-screen', () => {
    locked = false
    tick()
  })
  powerMonitor.on('suspend', () => {
    suspended = true
    end()
  })
  powerMonitor.on('resume', () => {
    suspended = false
    tick()
  })
  screen.on('display-removed', () => {
    disable()
    send('blind')
  })
  screen.on('display-added', () => {
    disable()
    send('blind')
  })
  return {
    shutdown: () => {
      closed = true
      clearInterval(clock)
      return automation.close()
    },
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
          if (ok && rendered && book.forget(book.data.memories[0].id) && book.clear()) {
            const wc = panel.webContents
            const testTab = async (name: string, needle: string) => {
              await wc.executeJavaScript(
                "Array.from(document.querySelectorAll('nav button')).find(b=>b.textContent===" +
                  JSON.stringify(name) +
                  ').click()',
              )
              for (let attempt = 0; attempt < 40; attempt++) {
                if (
                  await wc.executeJavaScript(
                    'document.body.innerText.includes(' + JSON.stringify(needle) + ')',
                  )
                )
                  return
                await new Promise((ok) => setTimeout(ok, 100))
              }
              throw Error('Falha no painel ' + name)
            }
            await testTab('Skills', 'Responder comentário')
            await testTab('Notas', '09:30: gravar vídeo')
            await testTab('Ajustes', 'Charon')
            console.log('Painel OK - skills, agenda e ajustes')
            if (!app.isPackaged) {
              const when = new Date(Date.now() + 60000)
              // Wait until one minute before the target minute rolls over in local wall time.
              const routine = desk.add(
                when.toTimeString().slice(0, 5),
                [when.getDay()],
                'Bom dia de teste',
              )
              refresh()
              await testTab('Rotinas', 'Bom dia de teste')
              for (let n = 0; n < 135 && !testNotice; n++)
                await new Promise((ok) => setTimeout(ok, 500))
              if (testNotice !== 'Rotina · Bom dia de teste' || !desk.get(routine.id).ultimaVez)
                throw Error('Relógio da rotina')
              console.log('ROTINA OK - próximo minuto, sem microfone, Gemini ou Claude')
            }
            return
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      throw Error('panel/card')
    },
  }
}
