import {
  app,
  desktopCapturer,
  shell,
  ipcMain,
  type BrowserWindow,
  type IpcMainInvokeEvent,
} from 'electron'
import { Projects, cleanProject } from './projects'
import { deskTools } from './desk'
import type { Organizer } from './organizer'
import path from 'node:path'
import { ChromeProfile, WebActions } from './browser'
import { Supervisor, Refusal, check, field, site, createText, fileName } from './policy'
import { operate } from './operator'
import { openApp } from './apps'
import { computerTools, type ActionUpdate, type ToolResult } from './controls'

const labels: Record<string, string> = {
  pedir_ao_claude_code: 'Pedido ao Claude Code',
  chrome: 'Chrome',
  abrir_site: 'Abrir site no navegador padrão',
  abrir_programa: 'Abrir aplicativo',
  abrir_pasta: 'Abrir pasta',
  salvar_texto: 'Salvar texto na Área de Trabalho',
  operar_programa: 'Operador do Windows',
}
const folders = new Map<string, 'desktop' | 'downloads' | 'documents'>([
  ['desktop', 'desktop'],
  ['downloads', 'downloads'],
  ['documentos', 'documents'],
])
export function installAutomation(o: {
  notify: (n: import('./desk').Notice) => void
  desk: Organizer
  orb: BrowserWindow
  smoke: boolean
  key: () => string
  fromOrb: (e: IpcMainInvokeEvent) => boolean
  fromPanel: (e: IpcMainInvokeEvent) => boolean
  voice: () => boolean
  vision: () => boolean
  stepAside: () => void
  refresh: () => void
}) {
  const chrome = new ChromeProfile(path.join(app.getPath('userData'), 'chrome-perfil'))
  const web = new WebActions()
  let selected: string | undefined
  let choices = new Map<string, string>()
  let visualJob = false
  function publish(result?: ToolResult) {
    if (o.orb.isDestroyed()) return
    const state = gate.state
    const update: ActionUpdate = {
      current: state.events[0]?.label || '',
      pending: state.pending,
      result,
    }
    o.orb.webContents.send('pc:status', update)
  }
  const gate: Supervisor = new Supervisor(
    () => {
      o.refresh()
      publish()
    },
    (value) => publish(value),
  )
  const projects = new Projects({
    desk: o.desk,
    notify: o.notify,
    kit: path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'site-kit'),
    log: (s, kind) => gate.log(s, kind),
    open: async (url, signal) => {
      signal.throwIfAborted()
      const base = await chrome.open()
      signal.throwIfAborted()
      const preview = await base.context().newPage()
      try {
        signal.throwIfAborted()
        await preview.goto(url, { waitUntil: 'load', timeout: 15000 })
        signal.throwIfAborted()
        await preview.locator('#root > *').first().waitFor({ state: 'attached', timeout: 8000 })
        signal.throwIfAborted()
        await preview.bringToFront()
      } catch (error) {
        await preview.close().catch(() => {})
        throw error
      }
    },
  })
  ipcMain.handle('pc:project-stop', (e) => {
    if (o.fromPanel(e)) projects.stop()
  })
  const reset = () => {
    selected = undefined
    choices.clear()
    web.reset()
    gate.enable(false)
  }
  ipcMain.handle('pc:switch', (e, on) => {
    if (!o.fromPanel(e) || o.smoke) return false
    if (on === true && o.voice() && o.orb.isVisible()) gate.enable(true)
    else {
      projects.stop()
      reset()
    }
    return gate.state.enabled
  })
  ipcMain.handle('pc:chrome', async (e) => {
    if (!o.fromPanel(e) || o.smoke) return false
    try {
      await chrome.open()
      gate.log('Chrome do Jarvis aberto', 'done')
      return true
    } catch (err) {
      gate.log(err instanceof Refusal ? err.message : 'Não foi possível abrir o Chrome.', 'error')
      return false
    }
  })
  ipcMain.handle('pc:windows', async (e) => {
    if (!o.fromPanel(e) || !gate.state.enabled || o.smoke) return []
    const windows = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 0, height: 0 },
    })
    choices = new Map(
      windows
        .filter((x) => /^window:\d+:/.test(x.id) && x.name && !/jarvis/i.test(x.name))
        .map((x) => [x.id.split(':')[1], x.name.slice(0, 90)]),
    )
    return [...choices].map(([id, title]) => ({ id, title }))
  })
  ipcMain.handle('pc:choose', (e, id) => {
    if (!o.fromPanel(e) || !gate.state.enabled || o.smoke) return false
    if (visualJob) gate.cancel()
    selected = choices.has(id) ? id : undefined
    o.refresh()
    return !!selected
  })
  ipcMain.handle('pc:cancel', (e, id) => {
    if (o.fromOrb(e) || o.fromPanel(e)) {
      gate.cancel(typeof id === 'string' ? id : undefined)
      web.reset()
    }
  })
  ipcMain.handle('pc:answer', (e, id, answer) => {
    if (
      (!o.fromOrb(e) && !o.fromPanel(e)) ||
      !o.voice() ||
      !o.orb.isVisible() ||
      typeof id !== 'string' ||
      typeof answer !== 'string'
    )
      return false
    return gate.answer(id, answer)
  })
  ipcMain.handle('pc:task', async (e, id, name, a) => {
    if (
      !o.fromOrb(e) ||
      !o.voice() ||
      !o.orb.isVisible() ||
      o.smoke ||
      typeof id !== 'string' ||
      !id ||
      !computerTools.includes(name) ||
      !a ||
      typeof a !== 'object'
    )
      return { error: 'Solicitação indisponível.' }
    const personal = deskTools.some((t) => t === name)
    const label =
      (labels[name] || String(name).replaceAll('_', ' ')) +
      (name === 'chrome' ? ' · ' + String(a.acao).slice(0, 24) : '')
    return gate.run(
      id,
      label,
      async (w) => {
        if (name === 'pedir_ao_claude_code') {
          check(!projects.busy, 'Há um site em construção. Aguarde o aviso de conclusão.')
          const project = cleanProject(a.projeto),
            brief = field(a.pedido, 3500)
          await w.approve(
            'Enviar ao Claude Code o pedido “' +
              brief +
              '” para criar ' +
              project +
              ', instalar as dependências e abrir a prévia local? Pode haver cobrança.',
          )
          w.signal.throwIfAborted()
          projects.start(project, brief)
          return {
            iniciado: true,
            projeto: project,
            instrucao:
              'O trabalho continua em segundo plano. Aguarde o aviso de conclusão e siga conversando normalmente.',
          }
        }
        if (personal) return o.desk.tool(name, a, w)
        if (name === 'chrome') {
          const page = await chrome.open()
          w.signal.throwIfAborted()
          if (a.acao === 'abrir') {
            const url = site(a.url)
            await w.approve('Abrir no Chrome do Jarvis o endereço ' + url + '?')
          }
          return web.run(page, a, w)
        }
        if (name === 'abrir_programa') {
          return { abertura_solicitada: await openApp(a.programa) }
        }
        if (name === 'abrir_pasta') {
          const folder = folders.get(a.pasta)
          check(folder, 'Pasta não permitida.')
          check(!(await shell.openPath(app.getPath(folder))), 'Não consegui abrir a pasta.')
          return { aberta: folder }
        }
        if (name === 'abrir_site') {
          const url = site(a.url)
          await w.approve('Abrir ' + url + ' no navegador padrão?')
          w.signal.throwIfAborted()
          await shell.openExternal(url)
          return { abertura_solicitada: true }
        }
        if (name === 'salvar_texto') {
          const file = fileName(a.nome),
            text = field(a.texto, 20000)
          await w.approve(
            'Criar ' + file + ' na Área de Trabalho com ' + text.length + ' caracteres?',
          )
          return { criado: await createText(app.getPath('desktop'), file, text, w.signal) }
        }
        if (name === 'operar_programa') {
          visualJob = true
          try {
            return await operate(a, w, {
              stepAside: o.stepAside,
              key: o.key,
              visible: o.vision,
              exe: path.join(
                app.isPackaged ? process.resourcesPath : __dirname,
                'JarvisOperator.exe',
              ),
            })
          } finally {
            visualJob = false
          }
        }
        throw new Refusal('Ferramenta inválida.')
      },
      personal,
    )
  })
  return {
    get building() {
      return projects.busy
    },
    stopProject: () => projects.stop(),
    log: gate.log.bind(gate),
    reset,
    stopVisual: () => {
      if (visualJob) gate.cancel()
    },
    snapshot: () => ({ ...gate.state, selected: selected ? choices.get(selected) : undefined }),
    close: () => {
      projects.close()
      reset()
      return chrome.close()
    },
  }
}
