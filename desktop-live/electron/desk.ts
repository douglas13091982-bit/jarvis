export const voices = ['Charon', 'Kore', 'Puck', 'Aoede', 'Fenrir', 'Leda', 'Orus', 'Zephyr']
export const themes = ['Oceano', 'Violeta', 'Esmeralda', 'Âmbar']
export const sizes = ['Pequena', 'Média', 'Grande']
export const defaults = { voice: voices[0], theme: themes[0], size: sizes[1] }
export type Preferences = typeof defaults
export type Doc = { title: string; body: string; file: string; when: string }
export type Routine = {
  id: string
  quando: { hora: string; dias: number[] }
  tarefa: string
  ativa: boolean
  ultimaVez: string
}
export type Desk = {
  skills: Doc[]
  notes: Doc[]
  routines: Routine[]
  prefs: Preferences
  warning: string
  building: boolean
}
export type Notice = { label: string; prompt: string }
export type Profile = { voice: string; skills: { title: string; when: string }[] }
export const deskTools = [
  'ler_skill',
  'listar_notas',
  'ler_nota',
  'salvar_nota',
  'criar_rotina',
  'listar_rotinas',
  'pausar_rotina',
  'retomar_rotina',
  'apagar_rotina',
] as const
export const tabs = ['Skills', 'Notas', 'Rotinas', 'Ajustes'] as const
