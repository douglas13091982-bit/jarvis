import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import type {Request, Response, Settings, Permissions, EngineEvent} from '../electron/protocol'
import {defaultPermissions, voices} from '../electron/protocol'
import './style.css'

declare global {
  interface Window {
    jarvis: {
      request:(request:Request)=>Promise<Response>,
      compact:()=>Promise<boolean>,
      emergencyStop:()=>Promise<void>,
      subscribe:(callback:(event:EngineEvent)=>void)=>()=>void
    }
  }
}
type Entry={role:string,text:string,time:string}
const stateNames:Record<string,string>={idle:'Em espera',connecting:'Conectando',listening:'Ouvindo',thinking:'Processando',speaking:'Falando',offline:'Conexão interrompida'}
const permissionNames:Record<Exclude<keyof Permissions,'arquivos'>,string>={
  apps:'Aplicativos do Windows',internet:'Pesquisar na internet',navegador:'Controlar navegador',whatsapp:'WhatsApp Web',
  downloads:'Baixar arquivos',comandos:'Comandos avançados',email:'Preparar e-mails',outros_drives:'Outros discos'
}
const time=()=>new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})
const initial:Settings={configured:false,name:'Douglas',voice:'Charon',model:'',headphones:false,permissions:defaultPermissions}
function Orb({status,level}:{status:string,level:number}){
  return <div className={'orb-shell '+status} style={{'--level':level} as React.CSSProperties} aria-label={stateNames[status]||status}>
    <div className="halo"/><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="orbit orbit-c"/>
    <div className="core"><div className="grid-sphere"/><div className="shine"/></div>
    <div className="orbit outer"/><span className="node node-a"/><span className="node node-b"/>
  </div>
}
function App(){
  const [settings,setSettings]=useState<Settings>(initial)
  const [status,setStatus]=useState('idle')
  const [level,setLevel]=useState(0)
  const [connected,setConnected]=useState(false)
  const [voiceOn,setVoiceOn]=useState(false)
  const [busy,setBusy]=useState(false)
  const [compact,setCompact]=useState(false)
  const [tab,setTab]=useState<'chat'|'settings'>('chat')
  const [entries,setEntries]=useState<Entry[]>([])
  const [activities,setActivities]=useState<{name:string,ok:boolean,time:string}[]>([])
  const [input,setInput]=useState('')
  const [key,setKey]=useState('')
  const [message,setMessage]=useState('')
  const [latency,setLatency]=useState<number|null>(null)
  const [name,setName]=useState(initial.name)
  const [voice,setVoice]=useState(initial.voice)
  const [headphones,setHeadphones]=useState(false)
  const [permissions,setPermissions]=useState<Permissions>(defaultPermissions)
  const bottom=useRef<HTMLDivElement>(null)
  const requestVersion=useRef(0)
  const sync=(s:Settings)=>{setSettings(s);setName(s.name);setVoice(s.voice);setHeadphones(s.headphones);setPermissions(s.permissions)}
  async function load(){
    if(!window.jarvis){setMessage('Abra este projeto no Electron para utilizar o motor.');return}
    const result=await window.jarvis.request({action:'settings'})
    if(result.ok&&result.settings){sync(result.settings);setConnected(true);setMessage('')}
    else setMessage(result.error||'Motor indisponível.')
  }
  useEffect(()=>{
    if(!window.jarvis){void load();return}
    const off=window.jarvis.subscribe(e=>{
      if(e.event==='engine'){setConnected(e.connected);if(!e.connected){setVoiceOn(false);setBusy(false)}if(e.message)setMessage(e.message)}
      if(e.event==='state'){setStatus(e.state);if(e.state==='idle')setLevel(0)}
      if(e.event==='level')setLevel(e.level)
      if(e.event==='latency')setLatency(e.seconds)
      if(e.event==='compact')setCompact(e.active)
      if(e.event==='transcript')setEntries(old=>[...old,{role:e.role,text:e.text,time:time()}].slice(-100))
      if(e.event==='tool')setActivities(old=>[{name:e.name,ok:e.ok,time:time()},...old].slice(0,12))
    })
    void load()
    return off
  },[])
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth',block:'end'})},[entries])
  async function invoke(req:Request){
    if(!window.jarvis)return {ok:false,error:'Motor disponível apenas no Electron.'} as Response
    const version=++requestVersion.current
    setBusy(true);setMessage('')
    try{
      const r=await window.jarvis.request(req)
      if(version!==requestVersion.current)return {ok:false,error:'Sessão interrompida.'}
      if(!r.ok)setMessage(r.error||'Não foi possível concluir.')
      return r
    }catch{setMessage('Falha na comunicação local.');return {ok:false}}
    finally{if(version===requestVersion.current)setBusy(false)}
  }
  async function toggleVoice(){
    const start=!voiceOn
    if(start&&!settings.configured){setTab('settings');setMessage('Adicione sua chave do Gemini para começar.');return}
    const r=await invoke({action:start?'start':'stop'})
    if(r.ok)setVoiceOn(start)
  }
  async function send(text=input){
    if(busy||voiceOn||!text.trim())return
    if(!settings.configured){setTab('settings');setMessage('Adicione sua chave do Gemini para começar.');return}
    setInput('');await invoke({action:'ask',text:text.trim()})
  }
  async function stop(){
    requestVersion.current++
    await window.jarvis?.emergencyStop()
    setVoiceOn(false);setBusy(false);setStatus('idle');setLevel(0)
    setMessage('Sessão interrompida. O que já foi executado não é desfeito.')
  }
  async function save(){
    const req:Request={action:'configure',name,voice,headphones,permissions,...(key.trim()?{key:key.trim()}:{})}
    const result=await invoke(req);setKey('')
    if(result.ok&&result.settings){sync(result.settings);setMessage('Configurações salvas neste computador.')}
  }
  async function clearChat(){
    const r=await invoke({action:'reset'})
    if(r.ok){setEntries([]);setActivities([])}
  }
  const label=stateNames[status]||status
  const ready=connected&&settings.configured
  if(compact)return <main className="compact">
    <header><span className="wordmark">JARVIS</span><button className="icon-button" onClick={()=>window.jarvis?.compact()} title="Expandir">↗</button></header>
    <Orb status={status} level={level}/>
    <div className="compact-state"><i className={voiceOn?'dot live':'dot'}/>{label}</div>
    <button className={voiceOn?'action listening-btn':'action'} onClick={toggleVoice} disabled={busy}>{voiceOn?'Desativar microfone':'Ativar microfone'}</button>
    {message&&<small className="compact-message">{message}</small>}
    <button className="text-button danger" onClick={stop}>Parar sessão</button>
  </main>
  return <main className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon">J</div><div><strong>JARVIS</strong><small>DESKTOP</small></div></div>
      <nav>
        <button className={tab==='chat'?'nav active':'nav'} onClick={()=>setTab('chat')}><span>◉</span> Assistente</button>
        <button className={tab==='settings'?'nav active':'nav'} onClick={()=>setTab('settings')}><span>⚙</span> Configurações</button>
      </nav>
      <div className="side-bottom"><div className="connection"><i className={ready?'dot live':'dot'}/><span>{ready?'Motor disponível':connected?'Configuração necessária':'Motor desconectado'}</span></div>
      <button className="text-button" onClick={()=>void load()} disabled={busy}>Reconectar / atualizar</button>
      <div className="divider"/><small>Electron · React · TypeScript</small><small>v0.13.0 · Prévia</small></div>
    </aside>
    <section className="workspace">
      <header className="topbar"><div><span className="eyebrow">ASSISTENTE PESSOAL</span><h1>{tab==='chat'?'Central de comando':'Configurações'}</h1></div><button className="outline" onClick={()=>window.jarvis?.compact()}>◫ Modo flutuante</button></header>
      {tab==='chat'?<div className="dashboard">
        <section className="voice-panel">
          <div className="panel-heading"><div><span className="eyebrow">GEMINI LIVE</span><h2>Olá, {settings.name||'Douglas'}.</h2></div><span className={'status-chip '+(voiceOn?'on':'')}><i className={voiceOn?'dot live':'dot'}/>{label}</span></div>
          <div className="orb-region"><Orb status={status} level={level}/></div>
          <div className="wave" aria-hidden="true">{Array.from({length:31},(_,i)=><span key={i} style={{height: 4+Math.abs(Math.sin(i*.53))*level*36}}/>)}</div>
          <p className="voice-copy">{voiceOn?'Microfone da sessão de voz ativado.':'Ative o microfone para conversar por voz.'}</p>
          <button className={voiceOn?'action listening-btn':'action'} disabled={busy} onClick={toggleVoice}>{voiceOn?'■ Desativar microfone':'◉ Ativar microfone'}</button>
          <div className="metrics"><div><small>Sessão</small><strong>{voiceOn?'Voz ao vivo':'Texto / espera'}</strong></div><div><small>Latência</small><strong>{latency===null?'—':latency.toFixed(1)+' s'}</strong></div></div>
        </section>
        <section className="chat-panel">
          <div className="chat-heading"><div><h2>Conversa</h2><small>Histórico desta sessão</small></div><button className="icon-button" disabled={busy||voiceOn} onClick={clearChat} title="Nova conversa">＋</button></div>
          <div className="messages">
            {entries.length===0?<div className="empty"><div className="empty-icon">✦</div><h3>Como posso ajudar?</h3><p>Envie uma mensagem ou use o microfone.</p><div className="suggestions">{['Que horas são agora?','Abra a calculadora','Liste os aplicativos abertos'].map(t=><button key={t} disabled={busy||voiceOn} onClick={()=>send(t)}>{t}<span>↗</span></button>)}</div></div>:entries.map((e,i)=><article key={i} className={'bubble '+(e.role==='voce'?'user':'assistant')}><div className="bubble-meta">{e.role==='voce'?'Você':e.role==='sistema'?'Sistema':'Jarvis'}<time>{e.time}</time></div><p>{e.text}</p></article>)}
            {busy&&status==='thinking'&&<div className="typing">Jarvis está processando…</div>}<div ref={bottom}/>
          </div>
          <form className="input-row" onSubmit={e=>{e.preventDefault();void send()}}><input placeholder={voiceOn?'Desative o microfone para digitar':'Digite seu comando…'} aria-label="Mensagem" value={input} onChange={e=>setInput(e.target.value)} disabled={voiceOn||busy} maxLength={8000}/><button className="send" disabled={!input.trim()||busy||voiceOn} title="Enviar">↑</button></form>
        </section>
        <section className="activity"><div><h3>Atividades</h3><small>Resultados das ferramentas acionadas durante a voz</small></div><div className="activity-items">{activities.length?activities.slice(0,3).map((a,i)=><span key={i}>{a.ok?'✓':'!'} {a.name} · {a.time}</span>):<span>Nenhuma ação registrada nesta sessão.</span>}</div></section>
      </div>:<div className="settings-scroll">
        <section className="setting-card"><div className="setting-title"><h2>Conexão e voz</h2><span className="status-chip">{settings.configured?'Chave configurada':'Sem chave'}</span></div>
          <label>Chave API do Google Gemini<input type="password" autoComplete="off" placeholder={settings.configured?'Digite apenas para substituir':'Cole sua chave do Google AI Studio'} value={key} onChange={e=>setKey(e.target.value)} /></label>
          <div className="two-cols"><label>Como devo chamar você?<input value={name} maxLength={40} onChange={e=>setName(e.target.value)}/></label><label>Voz<select value={voice} onChange={e=>setVoice(e.target.value)}>{voices.map(v=><option key={v}>{v}</option>)}</select></label></div>
          <label className="switch-line"><div><strong>Usar fones de ouvido</strong><small>Permite escutar enquanto o Jarvis fala. Sem fones, evita eco.</small></div><input type="checkbox" checked={headphones} onChange={e=>setHeadphones(e.target.checked)}/></label>
          {settings.model&&<small className="model">Modelo configurado: {settings.model}</small>}
        </section>
        <section className="setting-card"><h2>Permissões de execução</h2><p>Ative apenas as ferramentas que deseja usar. As confirmações de ações sensíveis continuam valendo.</p>
          <label>Arquivos<select value={permissions.arquivos} onChange={e=>setPermissions(p=>({...p,arquivos:e.target.value as Permissions['arquivos']}))}><option value="nenhum">Bloqueados</option><option value="ler">Somente leitura</option><option value="ler_gravar">Ler e gravar</option><option value="ler_gravar_excluir">Ler, gravar e excluir</option></select></label>
          <div className="perms">{Object.entries(permissionNames).map(([id,label])=><label key={id} className="switch-line"><strong>{label}</strong><input type="checkbox" checked={permissions[id as Exclude<keyof Permissions,'arquivos'>]} onChange={e=>setPermissions(p=>({...p,[id]:e.target.checked}))}/></label>)}</div>
        </section>
        <section className="setting-card"><h2>Atalhos do Windows</h2><div className="shortcut-list"><span>Mostrar assistente <kbd>Ctrl Alt J</kbd></span><span>Mostrar / ocultar <kbd>Ctrl Alt H</kbd></span><span>Parar sessão <kbd>Ctrl Alt P</kbd></span></div></section>
        <button className="action" onClick={save} disabled={busy||voiceOn}>Salvar configurações</button>{voiceOn&&<p>Desative o microfone antes de salvar.</p>}
      </div>}
      <footer><span role="status">{message||(voiceOn?'Sessão de voz ativada.':ready?'Pronto para receber comandos.':'Configure o Gemini para começar.')}</span><button className="text-button danger" onClick={stop}>■ Parar sessão</button></footer>
    </section>
  </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
