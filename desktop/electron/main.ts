import { app, BrowserWindow, ipcMain, globalShortcut, screen, session, type IpcMainInvokeEvent } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { validRequest, type Request, type Response, type EngineEvent } from './protocol'

let win: BrowserWindow|null = null
let compact = false
let proc: ChildProcessWithoutNullStreams|null = null
let seq = 0
let closing = false
let readyUrl = ''
const pending = new Map<number, {resolve:(r:Response)=>void,timer:ReturnType<typeof setTimeout>}>()
const publish = (event:EngineEvent) => { if(win && !win.isDestroyed()) win.webContents.send('jarvis:event',event) }
function failPending(message:string) {
  for(const item of pending.values()){clearTimeout(item.timer);item.resolve({ok:false,error:message})}
  pending.clear()
}
function startEngine() {
  if(proc && proc.exitCode===null && !proc.killed) return proc
  const root = path.resolve(__dirname, '../..')
  const packaged = path.join(process.resourcesPath,'engine','JarvisEngine.exe')
  const venv = path.join(root,'.venv-build',process.platform==='win32'?'Scripts/python.exe':'bin/python')
  const exe = app.isPackaged ? packaged : (existsSync(venv)?venv:process.platform==='win32'?'python':'python3')
  const args = app.isPackaged ? [] : ['-u','-m','jarvis.electron_bridge']
  const env = {...process.env, PYTHONUTF8:'1', PYTHONUNBUFFERED:'1'}
  const child = spawn(exe,args,{cwd:app.isPackaged?path.dirname(packaged):root,env,windowsHide:true,stdio:'pipe',shell:false})
  proc=child
  createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>{
    if(proc!==child || line.length>200000) return
    try {
      const data=JSON.parse(line)
      if (typeof data.id==='number'){
        const item=pending.get(data.id);if(item){clearTimeout(item.timer);pending.delete(data.id);item.resolve(data.response)}
      } else if(typeof data.event==='string') publish(data)
    } catch { /* Ignora saída não pertencente ao protocolo. */ }
  })
  // Drena stderr sem mostrar possíveis dados privados na interface; o motor tem log próprio.
  child.stderr.resume()
  child.stdin.on('error',()=>{if(proc===child)failPending('A comunicação com o motor foi interrompida.')})
  const ended=()=>{
    if(proc!==child) return
    proc=null; failPending('Motor encerrado. Tente novamente.')
    publish({event:'engine',connected:false,message:'Motor desconectado.'})
    publish({event:'state',state:'idle'})
  }
  child.once('error',ended); child.once('exit',ended)
  return child
}
function stopEngine() {
  const child=proc;proc=null
  failPending('Sessão interrompida.')
  if(child){child.stdin.end();child.kill()}
  publish({event:'state',state:'idle'})
  publish({event:'engine',connected:false,message:'Sessão interrompida.'})
}
function request(req:Request):Promise<Response>{
  if(closing) return Promise.resolve({ok:false,error:'Jarvis está encerrando.'})
  if(pending.size>0) return Promise.resolve({ok:false,error:'Outra solicitação está em andamento. Use Parar sessão se necessário.'})
  const child=startEngine();const id=++seq
  return new Promise(resolve=>{
    const timer=setTimeout(()=>{
      pending.delete(id); stopEngine(); resolve({ok:false,error:'O motor demorou a responder e foi interrompido. Confira se uma ação externa já ocorreu.'})
    },req.action==='ask'?300000:25000)
    pending.set(id,{resolve,timer})
    child.stdin.write(JSON.stringify({id,...req})+'\n',err=>{
      if(err){clearTimeout(timer);pending.delete(id);resolve({ok:false,error:'Não foi possível conectar ao motor.'})}
    })
  })
}
function trusted(event:IpcMainInvokeEvent) {
  return !!win && event.sender===win.webContents && event.senderFrame?.url===readyUrl && event.senderFrame===win.webContents.mainFrame
}
function toggleCompact() {
  if(!win) return false
  compact=!compact
  if(compact){
    const area=screen.getDisplayMatching(win.getBounds()).workArea
    win.setMinimumSize(280,280); win.setSize(320,340)
    win.setPosition(area.x+area.width-336,area.y+area.height-356)
    win.setAlwaysOnTop(true,'floating')
  }else{
    win.setAlwaysOnTop(false);win.setMinimumSize(840,640);win.setSize(1150,760);win.center()
  }
  publish({event:'compact',active:compact})
  return compact
}
function openWindow() {
  win=new BrowserWindow({width:1150,height:760,minWidth:840,minHeight:640,
    backgroundColor:'#081019',title:'Jarvis Desktop',autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}})
  const index=path.join(__dirname,'../dist/index.html')
  readyUrl=pathToFileURL(index).href
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.webContents.on('will-attach-webview',e=>e.preventDefault())
  win.on('closed',()=>{win=null;stopEngine()})
  void win.loadFile(index)
}
if(!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',()=>{win?.show();win?.focus()})
  app.whenReady().then(()=>{
    session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
    session.defaultSession.setPermissionCheckHandler(()=>false)
    ipcMain.handle('jarvis:request', (event,req:unknown)=> trusted(event)&&validRequest(req)?request(req):{ok:false,error:'Solicitação inválida.'})
    ipcMain.handle('jarvis:compact',e=>trusted(e)?toggleCompact():false)
    ipcMain.handle('jarvis:emergency',e=>{if(trusted(e))stopEngine()})
    openWindow()
    globalShortcut.register('Control+Alt+J',()=>{win?.show();win?.focus()})
    globalShortcut.register('Control+Alt+H',()=>{if(win?.isVisible())win.hide();else win?.show()})
    globalShortcut.register('Control+Alt+P',()=>stopEngine())
  })
  app.on('window-all-closed',()=>app.quit())
  app.on('before-quit',()=>{closing=true;stopEngine();globalShortcut.unregisterAll()})
}
