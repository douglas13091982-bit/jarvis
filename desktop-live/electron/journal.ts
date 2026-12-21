import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { blank, cleanTurn, memoryOf, type Journal } from './features.ts'
type Codec = {
  isEncryptionAvailable: () => boolean
  encryptString: (text: string) => Buffer
  decryptString: (data: Buffer) => string
}
export class Notebook {
  data: Journal = blank()
  available = false
  private file: string
  private codec: Codec
  constructor(folder: string, codec: Codec) {
    this.file = path.join(folder, 'conversas-v1.bin')
    this.codec = codec
    try {
      if (!codec.isEncryptionAvailable()) return
      mkdirSync(folder, { recursive: true })
      if (existsSync(this.file)) {
        const data = JSON.parse(codec.decryptString(readFileSync(this.file)))
        if (!Array.isArray(data?.memories) || !Array.isArray(data?.history)) return
        this.data = data
      }
      this.available = true
    } catch {
      /* keep unreadable data untouched */
    }
  }
  private write(next: Journal) {
    if (!this.available) return false
    try {
      writeFileSync(this.file + '.tmp', this.codec.encryptString(JSON.stringify(next)), { mode: 0o600 })
      renameSync(this.file + '.tmp', this.file)
      this.data = next
      return true
    } catch {
      this.available = false
      return false
    }
  }
  record(input: unknown, complete: boolean) {
    const t = cleanTurn(input)
    if (!t) return 'empty'
    const fact = complete ? memoryOf(t.user) : ''
    const at = Date.now(),
      memories = this.data.memories.slice()
    const duplicate = memories.some(
      (m) =>
        m.text.localeCompare(fact, 'pt-BR', { sensitivity: 'base', ignorePunctuation: true }) === 0,
    )
    if (fact && !duplicate && memories.length < 60)
      memories.unshift({ id: randomUUID(), text: fact, at })
    if (!this.write({ memories, history: [{ ...t, at }, ...this.data.history].slice(0, 150) }))
      return 'error'
    if (!fact) return 'history'
    return duplicate ? 'duplicate' : memories[0]?.text === fact ? 'saved' : 'full'
  }
  forget(id: string) {
    if (!this.data.memories.some((m) => m.id === id)) return false
    return this.write({ ...this.data, memories: this.data.memories.filter((m) => m.id !== id) })
  }
  clear() {
    return this.write({ ...this.data, history: [] })
  }
}
