import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {LiveController,type View} from './live'
import type {JarvisAPI} from '../electron/shared'
import './style.css'
declare global {interface Window {jarvisLive:JarvisAPI}}
const initial:View={status:'idle',level:0,user:'',assistant:'',message:''}
const text={idle:'Em espera',connecting:'Conectando',listening:'Ouvindo',speaking:'Falando',error:'Atenção'}
function App(){
  const [view,setView]=useState(initial);const controller=useRef<LiveController|null>(null)
  useEffect(()=>{
    if(!window.jarvisLive)return
    const c=new LiveController(window.jarvisLive,setView);controller.current=c
    const off=window.jarvisLive.subscribe(cmd=>cmd==='toggle'?c.toggle():c.stop())
    window.jarvisLive.ready()
    return()=>{off();c.stop();controller.current=null}
  },[])
  return <main className="flex h-screen flex-col items-center justify-start select-none" data-state={view.status}>
    <div className="drag-zone" title="Arraste para mover a esfera"><span/><span/><span/></div>
    <button className={'orb '+view.status} aria-label={view.status==='idle'||view.status==='error'?'Iniciar conversa por voz':'Parar conversa por voz'} title="Clique para conversar · botão direito para menu" onClick={()=>controller.current?.toggle()} style={{'--level':view.level} as React.CSSProperties}>
      <div className="halo"/><div className="orbit orbit-1"/><div className="orbit orbit-2"/><div className="orbit orbit-3"/>
      <div className="sphere"><div className="surface"/><div className="light"/></div>
      <div className="outer"/><i className="satellite s1"/><i className="satellite s2"/>
    </button>
    <div className="status" role="status"><i/>{text[view.status]}</div>
    <section className="caption" aria-live="polite">
      {view.message?<p className={view.status==='error'?'error-text':''}>{view.message}</p>:view.user||view.assistant?<>{view.user&&<p><b>Você</b> {view.user}</p>}{view.assistant&&<p><b>Jarvis</b> {view.assistant}</p>}</>:<p className="help">{view.status==='idle'?'Clique na esfera ou Ctrl + Alt + J':'Fale comigo'}</p>}
      {view.status==='error'&&<button className="setup" onClick={()=>void window.jarvisLive.setup()}>Configurar Gemini</button>}
    </section>
  </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
