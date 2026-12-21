import { contextBridge, ipcRenderer } from 'electron'
import type { Request, Response, EngineEvent } from './protocol'
contextBridge.exposeInMainWorld('jarvis', {
  request: (request:Request):Promise<Response> => ipcRenderer.invoke('jarvis:request', request),
  compact: ():Promise<boolean> => ipcRenderer.invoke('jarvis:compact'),
  emergencyStop: ():Promise<void> => ipcRenderer.invoke('jarvis:emergency'),
  subscribe: (callback:(event:EngineEvent)=>void) => {
    const handler = (_:Electron.IpcRendererEvent, event:EngineEvent) => callback(event)
    ipcRenderer.on('jarvis:event', handler)
    return () => ipcRenderer.removeListener('jarvis:event', handler)
  }
})
