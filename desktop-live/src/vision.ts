import type { JarvisAPI } from '../electron/shared.ts'
type State = 'off' | 'waiting' | 'on'
export class ScreenFeed {
  private seq = 0
  private epoch = 0
  private last = 0
  private timer?: ReturnType<typeof setTimeout>
  private failures = 0
  private api: Pick<JarvisAPI, 'vision' | 'frame'>
  private notify: (value: State, error?: string) => void
  private transmit: (image: string) => boolean
  constructor(
    api: Pick<JarvisAPI, 'vision' | 'frame'>,
    transmit: (image: string) => boolean,
    notify: (value: State, error?: string) => void,
  ) {
    this.api = api
    this.transmit = transmit
    this.notify = notify
  }
  get recent() {
    return this.epoch > 0 && this.last > 0 && Date.now() - this.last < 4000
  }
  private wanted = false
  request() {
    this.wanted = true
    this.notify('waiting')
  }
  stop(error?: string) {
    this.wanted = false
    this.pause()
    this.notify('off', error)
    void this.api.vision(false).catch(() => {})
  }
  pause() {
    this.seq++
    this.last = 0
    this.epoch = 0
    clearTimeout(this.timer)
    if (this.wanted) this.notify('waiting')
  }
  async resume() {
    if (!this.wanted) return
    this.pause()
    const seq = this.seq
    try {
      const epoch = await this.api.vision(true)
      if (seq !== this.seq) return
      if (!epoch) {
        this.stop()
        return
      }
      this.epoch = epoch
      this.failures = 0
      const tick = async () => {
        if (seq !== this.seq) return
        let image: string | null = null
        try {
          image = await this.api.frame(epoch)
        } catch {}
        if (seq !== this.seq) return
        if (image && this.transmit(image)) {
          this.last = Date.now()
          this.failures = 0
          this.notify('on')
        } else if (++this.failures >= 3) {
          this.stop('Não consegui ler o monitor principal. A visão foi desligada.')
          return
        }
        if (seq === this.seq) this.timer = setTimeout(() => void tick(), 1050)
      }
      await tick()
    } catch {
      if (seq === this.seq) this.stop('Falha ao compartilhar a tela.')
    }
  }
}
