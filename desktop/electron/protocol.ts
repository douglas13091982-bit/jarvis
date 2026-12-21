export type Permissions = {
  arquivos: 'nenhum'|'ler'|'ler_gravar'|'ler_gravar_excluir',
  apps: boolean, internet: boolean, navegador: boolean, whatsapp: boolean,
  downloads: boolean, comandos: boolean, email: boolean, outros_drives: boolean
}
export type Settings = { configured: boolean, name: string, voice: string, model: string, headphones: boolean, permissions: Permissions }
export type Request = 
  | { action: 'settings'|'start'|'stop'|'reset' }
  | { action: 'ask', text: string }
  | { action: 'configure', key?: string, name: string, voice: string, headphones: boolean, permissions: Permissions }
export type EngineEvent = { event: 'state', state: string } | { event: 'level', level: number } |
  {event:'transcript', role:string, text:string} | {event:'tool', name:string, ok:boolean} |
  {event:'latency', seconds:number} | {event:'engine', connected:boolean, message?:string} |
  {event:'compact', active:boolean}
export type Response = { ok:boolean, error?:string, settings?:Settings, text?:string }
export const defaultPermissions: Permissions = {arquivos:'nenhum',apps:false,internet:false,navegador:false,whatsapp:false,downloads:false,comandos:false,email:false,outros_drives:false}
export const voices = ['Aoede','Charon','Fenrir','Kore','Leda','Orus','Puck','Zephyr']
export function validRequest(value: unknown): value is Request {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  if (['settings','start','stop','reset'].includes(String(v.action))) return Object.keys(v).length===1
  if (v.action==='ask') return typeof v.text==='string' && v.text.trim().length>0 && v.text.length<=8000
  if(v.action!=='configure' || typeof v.name!=='string' || v.name.length>40 || typeof v.voice!=='string' || !voices.includes(v.voice) || typeof v.headphones!=='boolean') return false
  if(v.key!==undefined && (typeof v.key!=='string' || !/^[A-Za-z0-9_.:\-]{1,256}$/.test(v.key))) return false
  const p=v.permissions as Record<string,unknown>|null
  return !!p && typeof p==='object' && Object.keys(p).length===Object.keys(defaultPermissions).length &&
    ['nenhum','ler','ler_gravar','ler_gravar_excluir'].includes(String(p.arquivos)) &&
    Object.keys(defaultPermissions).filter(k=>k!=='arquivos').every(k=>typeof p[k]==='boolean')
}
