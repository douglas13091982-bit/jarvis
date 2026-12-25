import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { publicError, type Chat, type VoiceEvent } from './router.ts'

// One worker per session. Credentials and conversation context stay in the main process.
export class Voice {
  private child?: ChildProcessWithoutNullStreams
  private abort = new AbortController()
  private timer?: ReturnType<typeof setTimeout>
  private listening = false
  private dir: string
  private emit: (e: VoiceEvent) => void
  constructor(dir: string, emit: (e: VoiceEvent) => void) {
    this.dir = dir
    this.emit = emit
  }
  stop() {
    this.abort.abort()
    clearTimeout(this.timer)
    const child = this.child
    this.child = undefined
    this.listening = false
    child?.kill()
  }
  private fail(
    message = 'Não consegui iniciar a voz local. Reinstale a versão completa para Windows.',
  ) {
    if (!this.child) return
    this.stop()
    this.emit({ kind: 'error', text: message })
  }
  private watchdog(ms: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(
      () => this.fail('O motor de voz demorou para responder. Reinicie a conversa.'),
      ms,
    )
  }
  private write(value: object) {
    const pipe = this.child?.stdin
    if (!pipe?.writable || pipe.writableLength > 256000) {
      this.fail('O áudio local parou de responder. Tente novamente.')
      return
    }
    pipe.write(JSON.stringify(value) + '\n')
  }
  audio(pcm: string) {
    if (
      this.listening &&
      typeof pcm === 'string' &&
      pcm.length === 1368 &&
      /^[a-zA-Z0-9+/]+==$/.test(pcm)
    )
      this.write({ pcm })
  }
  start(chat: Chat, program = path.join(this.dir, 'python.exe'), script = 'voice.py') {
    this.stop()
    const ac = (this.abort = new AbortController())
    const proc = (this.child = spawn(program, ['-I', '-B', script], {
      cwd: this.dir,
      windowsHide: true,
      env: {
        SystemRoot: process.env.SystemRoot,
        PATH: process.env.PATH,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        USERPROFILE: process.env.USERPROFILE,
        LOCALAPPDATA: process.env.LOCALAPPDATA,
      },
    }))
    this.watchdog(60000)
    const fail = () => {
      if (this.child === proc) this.fail()
    }
    proc.on('error', fail).on('exit', fail)
    proc.stdin.on('error', fail)
    proc.stderr.resume()
    let hello = true
    createInterface({ input: proc.stdout }).on('line', async (line) => {
      if (this.child !== proc) return
      try {
        const data = JSON.parse(line)
        if (data.kind === 'ready' && hello) {
          hello = false
          this.write({ say: 'Estou ouvindo.' })
        } else if (data.kind === 'ready') {
          clearTimeout(this.timer)
          this.listening = true
          this.emit({ kind: 'ready' })
        } else if (data.kind === 'thinking') {
          this.listening = false
          this.watchdog(45000)
          this.emit({ kind: 'thinking' })
        } else if (data.kind === 'heard' && typeof data.text === 'string') {
          this.listening = false
          this.emit({ kind: 'heard', text: data.text })
          this.watchdog(135000)
          const answer = await chat.ask(data.text, ac.signal)
          if (this.child !== proc) return
          this.watchdog(45000)
          this.emit({ kind: 'answer', text: answer })
          this.write({ say: answer })
        } else if (
          data.kind === 'audio' &&
          typeof data.pcm === 'string' &&
          data.pcm.length < 2800000
        ) {
          clearTimeout(this.timer)
          this.listening = true
          this.emit({ kind: 'audio', pcm: data.pcm })
        } else fail()
      } catch (e) {
        if (this.child === proc) this.fail(publicError(e))
      }
    })
  }
}
