import { contextBridge, ipcRenderer } from 'electron'
import type { Command, JarvisAPI } from './shared'
const api: JarvisAPI = {
  task: (id, name, args) => ipcRenderer.invoke('pc:task', id, name, args),
  answer: (id, answer) => ipcRenderer.invoke('pc:answer', id, answer),
  cancel: (id) => ipcRenderer.invoke('pc:cancel', id),
  control: (on) => ipcRenderer.invoke('pc:switch', on),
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
  ready: () => ipcRenderer.send('live:ready'),
  active: (value) => ipcRenderer.send('live:active', value),
  subscribe(handler) {
    const cb = (_: Electron.IpcRendererEvent, command: Command) => handler(command)
    ipcRenderer.on('live:command', cb)
    return () => ipcRenderer.removeListener('live:command', cb)
  },
}
contextBridge.exposeInMainWorld('jarvisLive', api)
