export type ActionState = {
  enabled: boolean
  events: { at: number; label: string; status: 'work' | 'error' | 'done' | 'ask' }[]
  pending: { id: string; label: string } | null
}
export type ToolResult = Record<string, unknown>
export type ActionUpdate = { current: string; pending: ActionState['pending']; result?: ToolResult }
import { deskTools } from './desk.ts'
export const computerTools = [
  ...deskTools,
  'pedir_ao_claude_code',
  'chrome',
  'abrir_programa',
  'abrir_pasta',
  'abrir_site',
  'salvar_texto',
  'operar_programa',
] as const
