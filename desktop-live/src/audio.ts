export function pcmToBase64(buffer: ArrayBuffer): string {
  let s = ''
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
export function decodePcm(base64: string): Float32Array {
  const raw = atob(base64)
  const out = new Float32Array(Math.floor(raw.length / 2))
  for (let i = 0; i < out.length; i++) {
    const v = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8)
    out[i] = (v >= 32768 ? v - 65536 : v) / 32768
  }
  return out
}
export function rms(samples: Float32Array): number {
  if (!samples.length) return 0
  let sum = 0
  for (const v of samples) sum += v * v
  return Math.min(1, Math.sqrt(sum / samples.length) * 4)
}
export function appendCaption(existing: string, delta: string): string {
  const next = delta.trim()
  if (!next) return delta && existing && !existing.endsWith(' ') ? existing + ' ' : existing
  if (next.startsWith(existing) && existing) return next.slice(0, 8000)
  if (existing.endsWith(next)) return existing
  return (existing + delta).trimStart().slice(0, 8000)
}
export class Playback {
  private sources = new Set<AudioBufferSourceNode>()
  private next = 0
  private context: AudioContext
  private onLevel: (n: number) => void
  private onEnd: () => void
  constructor(context: AudioContext, onLevel: (n: number) => void, onEnd: () => void) {
    this.context = context
    this.onLevel = onLevel
    this.onEnd = onEnd
  }
  get playing() {
    return this.sources.size > 0
  }
  play(base64: string, sampleRate = 24000) {
    const data = decodePcm(base64)
    if (!data.length) return
    if (this.next - this.context.currentTime > 25) throw new Error('playback overflow')
    const buffer = this.context.createBuffer(1, data.length, sampleRate)
    buffer.getChannelData(0).set(data)
    const src = this.context.createBufferSource()
    src.buffer = buffer
    src.connect(this.context.destination)
    this.next = Math.max(this.context.currentTime, this.next)
    const at = this.next
    this.next += buffer.duration
    this.sources.add(src)
    this.onLevel(rms(data))
    src.onended = () => {
      src.disconnect()
      this.sources.delete(src)
      if (!this.sources.size) {
        this.next = 0
        this.onLevel(0)
        this.onEnd()
      }
    }
    src.start(at)
  }
  clear() {
    for (const src of this.sources) {
      src.onended = null
      try {
        src.stop()
      } catch {}
      src.disconnect()
    }
    this.sources.clear()
    this.next = 0
    this.onLevel(0)
  }
}
