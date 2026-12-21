import { contextBridge, ipcRenderer } from 'electron'
import type { Command, JarvisAPI } from './shared'
const api: JarvisAPI = {
  router: (action, model = '', key = '') => ipcRenderer.invoke('router:manage', action, model, key),
  routing: () => ipcRenderer.invoke('router:enabled'),
  localStart: () => ipcRenderer.invoke('router:start'),
  localPcm: (data) => ipcRenderer.send('router:pcm', data),
  localEvent(fn) {
    const cb = (_: Electron.IpcRendererEvent, v: import('./router').VoiceEvent) => fn(v)
    ipcRenderer.on('router:event', cb)
    return () => ipcRenderer.removeListener('router:event', cb)
  },
  beginKey: (value) => ipcRenderer.invoke('key:begin', value),
  finishKey: (id, ok) => ipcRenderer.invoke('key:finish', id, ok),
  removeKey: () => ipcRenderer.invoke('key:remove'),
  aiStudio: () => ipcRenderer.invoke('key:studio'),
  caption: (value) => ipcRenderer.send('orb:caption', value),
  onCaption(fn) {
    const cb = (_: Electron.IpcRendererEvent, v: import('./shared').Caption) => fn(v)
    ipcRenderer.on('orb:caption', cb)
    return () => ipcRenderer.removeListener('orb:caption', cb)
  },
  profile: () => ipcRenderer.invoke('desk:profile'),
  prefs: () => ipcRenderer.invoke('desk:prefs'),
  manage: (action, args) => ipcRenderer.invoke('desk:manage', action, args),
  appearance(fn) {
    const cb = (_: Electron.IpcRendererEvent, p: import('./desk').Preferences) => fn(p)
    ipcRenderer.on('desk:appearance', cb)
    return () => ipcRenderer.removeListener('desk:appearance', cb)
  },
  notify(fn) {
    const cb = (_: Electron.IpcRendererEvent, n: import('./desk').Notice) => fn(n)
    ipcRenderer.on('desk:notify', cb)
    return () => ipcRenderer.removeListener('desk:notify', cb)
  },
  task: (id, name, args) => ipcRenderer.invoke('pc:task', id, name, args),
  answer: (id, answer) => ipcRenderer.invoke('pc:answer', id, answer),
  cancel: (id) => ipcRenderer.invoke('pc:cancel', id),
  control: (on) => ipcRenderer.invoke('pc:switch', on),
  stopProject: () => ipcRenderer.invoke('pc:project-stop'),
  chrome: () => ipcRenderer.invoke('pc:chrome'),
  windows: () => ipcRenderer.invoke('pc:windows'),
  choose: (id) => ipcRenderer.invoke('pc:choose', id),
  actions(fn) {
    const cb = (_: Electron.IpcRendererEvent, u: import('./controls').ActionUpdate) => fn(u)
    ipcRenderer.on('pc:status', cb)
    return () => ipcRenderer.removeListener('pc:status', cb)
  },
  snapshot: () => ipcRenderer.invoke('book:read'),
  memories: () => ipcRenderer.invoke('book:memories'),
  record: (turn, complete) => ipcRenderer.invoke('book:record', turn, complete),
  forget: (id) => ipcRenderer.invoke('book:forget', id),
  clear: () => ipcRenderer.invoke('book:clear'),
  panel: (sources) => ipcRenderer.send('book:panel', sources),
  draw: (d) => ipcRenderer.invoke('book:draw', d),
  diagram: () => ipcRenderer.invoke('book:diagram'),
  dismiss: () => ipcRenderer.send('book:dismiss'),
  frame: (epoch) => ipcRenderer.invoke('vision:frame', epoch),
  vision: (value) => ipcRenderer.invoke('vision:set', value),
  openSource: (url) => ipcRenderer.invoke('book:source', url),
  configured: () => ipcRenderer.invoke('live:configured'),
  token: () => ipcRenderer.invoke('live:token'),
  setup: () => ipcRenderer.invoke('live:setup'),
  ready: () => ipcRenderer.send(location.hash === '#panel' ? 'panel:ready' : 'live:ready'),
  active: (value) => ipcRenderer.send('live:active', value),
  subscribe(handler) {
    const cb = (_: Electron.IpcRendererEvent, command: Command) => handler(command)
    ipcRenderer.on('live:command', cb)
    return () => ipcRenderer.removeListener('live:command', cb)
  },
}
contextBridge.exposeInMainWorld('jarvisLive', api)
