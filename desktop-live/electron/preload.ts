import {contextBridge,ipcRenderer} from 'electron'
import type {Command,JarvisAPI} from './shared'
const api:JarvisAPI={
  configured:()=>ipcRenderer.invoke('live:configured'),token:()=>ipcRenderer.invoke('live:token'),setup:()=>ipcRenderer.invoke('live:setup'),
  ready:()=>ipcRenderer.send('live:ready'),active:(value)=>ipcRenderer.send('live:active',value),
  subscribe(handler){const cb=(_:Electron.IpcRendererEvent,command:Command)=>handler(command);ipcRenderer.on('live:command',cb);return()=>ipcRenderer.removeListener('live:command',cb)}
}
contextBridge.exposeInMainWorld('jarvisLive',api)
