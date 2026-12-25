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
import type { Command, Caption, TokenResult } from './shared'
import { GeminiKeys, cleanKey } from './gemini'
import { Router, type LocalAction } from './router'
import { Voice } from './voice'
import { execFileSync } from 'node:child_process'
import { openApp } from './apps'
import { localAppIntent } from './local-intent'
type Event = IpcMainEvent | IpcMainInvokeEvent
export function installFeatures(
  orb: BrowserWindow,
  url: string,
  send: (command: Command) => void,
  smoke: boolean,
  keys: GeminiKeys,
  mint: (secret: string) => Promise<TokenResult>,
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
  const router = new Router(app.getPath('userData'), safeStorage)
  const voiceDir = path.join(
    app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'dist-electron'),
    'voice',
  )
  const local = new Voice(voiceDir, (event) => {
    if (!orb.isDestroyed() && active && router.state.enabled)
      orb.webContents.send('router:event', event)
  })
  ipcMain.handle('router:enabled', (e) => fromOrb(e) && router.state.enabled)
  ipcMain.handle('router:manage', async (e, action, model, key) => {
    const allowed = () =>
      fromPanel(e) && !active && !vision && !locked && !suspended && !closed && !smoke
    if (
      !allowed() ||
      typeof key !== 'string' ||
      typeof model !== 'string' ||
      key.length > 1024 ||
      model.length > 180
    )
      return { ok: false, message: 'Encerre a conversa com Ctrl + Alt + P para editar.' }
    const result = await router.manage(action, model, key, allowed)
    if (result.ok && action !== 'list') {
      automation.reset()
      clearError()
    }
    return result
  })
  const allowedLocal = (e: Event) =>
    fromOrb(e) &&
    active &&
    !smoke &&
    !locked &&
    !suspended &&
    !closed &&
    orb.isVisible() &&
    router.state.enabled
  ipcMain.handle('router:start', (e) => {
    if (!allowedLocal(e)) return false
    try {
      local.start(router.chat(localAction))
      return true
    } catch {
      return false
    }
  })
  ipcMain.on('router:pcm', (e, data) => {
    if (allowedLocal(e)) local.audio(data)
  })
  const localAction: LocalAction = async (text, signal) => {
    const program = localAppIntent(text)
    if (!program) return undefined
    if (!active || !orb.isVisible() || locked || suspended || closed || !router.state.enabled || !automation.snapshot().enabled) return 'Ative Permitir controle na aba Ações do painel para abrir aplicativos.'
    signal.throwIfAborted()
    try { await openApp(program, signal); automation.log('Abertura solicitada: '+program, 'done'); return 'Solicitei a abertura de '+program+'.' }
    catch { return 'Não consegui abrir '+program+'.' }
  }
  let asked = ''
  function refresh() {
    panel?.webContents.send('live:command', 'refresh')
    // Sem fala, a pergunta de confirmação precisa aparecer na tela.
    const id = automation.snapshot().pending?.id ?? ''
    if (id && id !== asked) reveal()
    asked = id
  }
  function reveal() {
    if (smoke || locked || suspended || closed) return
    if (!panel) {
      destination = 'review'
      panel = aux('panel', true)
    } else {
      panel.showInactive()
      panel.moveTop()
    }
    deliver()
  }
  let destination: Command | undefined
  let listening = false
  let caption: Caption = { user: '', assistant: '', message: '', notice: '', error: false }
  ipcMain.on('orb:caption', (e, c) => {
    if (!fromOrb(e) || !c || typeof c !== 'object') return
    const trim = (v: unknown) => (typeof v === 'string' ? v.slice(-1200) : '')
    caption = {
      user: trim(c.user),
      assistant: trim(c.assistant),
      message: trim(c.message),
      notice: trim(c.notice),
      error: c.error === true,
    }
    panel?.webContents.send('orb:caption', caption)
  })
  function deliver() {
    if (!listening || !panel || !destination) return
    panel.webContents.send('live:command', destination)
    destination = undefined
  }
  ipcMain.on('panel:ready', (e) => {
    if (fromPanel(e)) {
      listening = true
      deliver()
    }
  })
  ipcMain.handle('key:studio', async (e) => {
    if (fromPanel(e) && !smoke) await shell.openExternal('https://aistudio.google.com/apikey')
  })
  ipcMain.handle('key:begin', async (e, raw) => {
    if (!fromPanel(e) || typeof raw !== 'string' || active || vision)
      return {
        ok: false,
        message: 'Encerre a conversa com Ctrl + Alt + P antes de testar a chave.',
      }
    const candidate = raw.trim() ? cleanKey(raw) : keys.current()
    if (!candidate)
      return {
        ok: false,
        message: 'Cole a chave completa do Google AI Studio, sem espaços no meio.',
      }
    const ticket = await mint(candidate)
    if (!ticket.ok) return ticket
    if (!fromPanel(e) || active || vision)
      return { ok: false, message: 'Teste interrompido. Tente novamente.' }
    return { ...ticket, id: raw.trim() ? keys.stage(candidate) : undefined }
  })
  function clearError() {
    caption = { user: '', assistant: '', message: '', notice: '', error: false }
    panel?.webContents.send('orb:caption', caption)
    send('cleared')
    refresh()
  }
  ipcMain.handle('key:finish', (e, id, ok) => {
    if (!fromPanel(e)) return false
    try {
      if (id === '' && ok === true && !active && !vision) {
        clearError()
        return true
      }
      const saved = keys.finish(id, ok === true && !active && !vision)
      if (saved) clearError()
      return saved
    } catch {
      return false
    }
  })
  ipcMain.handle('key:remove', (e) => {
    if (!fromPanel(e) || active || vision) return false
    try {
      keys.remove()
      clearError()
      return true
    } catch {
      return false
    }
  })
  const automation = installAutomation({
    orb,
    notify: announce,
    desk,
    smoke,
    key: () => keys.current(),
    fromOrb,
    fromPanel,
    refresh,
    voice: () => active,
    stepAside: () => {
      if (panel?.isFocused()) panel.blur()
    },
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
    if (!router.state.enabled) orb.webContents.send('desk:notify', n)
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
    local.stop()
    automation.stopProject()
    automation.reset()
    disable()
    dismiss()
    send('stop')
  }
  function toggleVision() {
    if (router.state.enabled) { showPanel('settings'); return }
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
  function aux(kind: 'panel' | 'card', quiet = false) {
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
      if (isCard || quiet) w.showInactive()
      else w.show()
    })
    w.on('closed', () => {
      if (panel === w) {
        panel = null
        listening = false
        destination = undefined
        keys.discard()
      }
      if (card === w) card = null
    })
    void w.loadURL(url + '#' + kind).catch(() => {
      if (!w.isDestroyed()) w.destroy()
    })
    return w
  }
  function showPanel(target?: 'sources' | 'settings' | 'review') {
    destination =
      target ??
      (!smoke && (router.state.enabled ? !router.state.model : !keys.status().configured) ? 'settings' : undefined)
    if (!panel) panel = aux('panel')
    else {
      if (panel.isMinimized()) panel.restore()
      panel.show()
      panel.focus()
    }
    deliver()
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
    if (fromOrb(e)) showPanel(openSources === true ? 'sources' : undefined)
  })
  ipcMain.handle('book:read', (e) =>
    fromPanel(e)
      ? {
          ...book.data,
          caption,
          router: router.state,
          keyStatus: keys.status(),
          desk: desk.snapshot(automation.building),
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
      local.stop()
      closed = true
      clearInterval(clock)
      return automation.close()
    },
    get routing() { return router.state.enabled },
    get pending() {
      return !!automation.snapshot().pending
    },
    showPanel,
    toggleVision,
    end,
    get vision() {
      return vision
    },
    setActive(value: boolean) {
      const starting = value && !active
      active = value
      if (starting) reveal()
      if (!value) {
        local.stop()
        automation.reset()
        disable()
        dismiss()
      }
      refresh()
    },
    async smokeCheck() {
      if (!smoke) return
      if (app.isPackaged) {
        execFileSync(path.join(voiceDir, 'python.exe'), ['-I', '-B', 'voice.py', '--test'], {cwd: voiceDir, stdio:'inherit', timeout: 80000})
        console.log('Motor local empacotado OK')
      }
      const clean = await orb.webContents.executeJavaScript(
        "!!document.querySelector('.orb') && !document.querySelector('.caption,.strip,.panel-open,.approve') && !document.body.innerText.trim()",
      )
      if (!clean) throw Error('A esfera exibe texto')
      const fake = 'test_only_1234567890_DO_NOT_USE'
      if (
        !keys.finish(keys.stage(fake), true) ||
        keys.current() !== fake ||
        JSON.stringify(keys.status()).includes(fake)
      )
        throw Error('Proteção da chave')
      keys.remove()
      console.log('Esfera sem texto e chave fictícia protegida pelo Windows OK')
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
            await testTab('Ajustes', 'Ollama')
            if (!(await wc.executeJavaScript("!!document.querySelector('#router-models') && document.body.innerText.includes('Testar e ativar')"))) throw Error('Painel Ollama')
            await wc.executeJavaScript("document.querySelector('#gemini-tab').click()")
            await new Promise(ok=>setTimeout(ok,250))
            if (
              !(await wc.executeJavaScript(
                "!!document.querySelector('input[type=password]') && document.body.innerText.includes('Testar e salvar')",
              ))
            )
              throw Error('Painel da chave')
            console.log('Campo de chave protegido OK')
            console.log('Painel OK - skills, agenda e ajustes')
            if (!app.isPackaged) {
              const when = new Date(Date.now() + 60000)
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
