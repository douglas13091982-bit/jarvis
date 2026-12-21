import { chromium, type Browser, type Page, type ElementHandle } from 'playwright-core'
import path from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { check, field, site, Refusal, type Work, type Result } from './policy.ts'
export function chromePath() {
  const file = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
    .filter(Boolean)
    .map((dir) => path.join(dir!, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    .find((f) => existsSync(f))
  check(file, 'Instale o Google Chrome para usar o navegador do Jarvis.')
  return file
}
export class ChromeProfile {
  private dir: string
  private child?: ChildProcess
  private browser?: Browser
  private opening?: Promise<Page>
  private page?: Page
  private closed = false
  constructor(dir: string) {
    this.dir = dir
  }
  async open() {
    if (this.page && !this.page.isClosed() && this.browser?.isConnected()) {
      await this.page.bringToFront()
      return this.page
    }
    if (!this.opening)
      this.opening = this.start().finally(() => {
        this.opening = undefined
      })
    return this.opening
  }
  private async start() {
    if (!this.browser?.isConnected()) {
      const file = path.join(this.dir, 'DevToolsActivePort')
      await mkdir(this.dir, { recursive: true })
      if (!this.child || this.child.exitCode !== null || this.child.killed) {
        const exe = chromePath()
        await rm(file, { force: true })
        check(!this.closed, 'Encerrando.')
        const child = spawn(
          exe,
          [
            '--user-data-dir=' + this.dir,
            '--remote-debugging-port=0',
            '--remote-debugging-address=127.0.0.1',
            '--no-first-run',
            '--no-default-browser-check',
            '--hide-crash-restore-bubble',
            '--window-size=1280,820',
            'about:blank',
          ],
          { stdio: 'ignore', shell: false },
        )
        this.child = child
        child.once('error', () => {
          if (this.child === child) this.child = undefined
        })
      }
      for (let attempt = 0; attempt < 50 && !this.closed; attempt++) {
        if (!this.child || this.child.exitCode !== null) break
        try {
          const [port, endpoint] = (await readFile(file, 'utf8')).trim().split(/\r?\n/)
          if (/^\d{1,5}$/.test(port) && /^\/devtools\/browser\/[a-f0-9-]+$/i.test(endpoint)) {
            this.browser = await chromium.connectOverCDP('ws://127.0.0.1:' + port + endpoint, {
              timeout: 3000,
              noDefaults: true,
            })
            break
          }
        } catch {}
        await delay(220)
      }
    }
    const ctx = this.browser?.contexts()[0]
    check(
      ctx && !this.closed,
      'Não consegui conectar ao Chrome do Jarvis. Feche apenas a janela desse perfil e tente novamente.',
    )
    const p = ctx.pages().find((p) => p.url() === 'about:blank') ?? (await ctx.newPage())
    p.setDefaultTimeout(3500)
    p.setDefaultNavigationTimeout(15000)
    this.page = p
    await p.bringToFront()
    return p
  }
  async close() {
    this.closed = true
    try {
      if (this.browser?.isConnected()) {
        const dev = await this.browser.newBrowserCDPSession()
        await dev.send('Browser.close')
      }
    } catch {
    } finally {
      await this.browser?.close().catch(() => {})
    }
  }
}
const query =
  'a[href],button,textarea,select,input:not([type="hidden"]),[contenteditable="true"],[role=button],[role=link],[role=textbox],[role=combobox],[role=option],[role=tab],[role=listitem],[tabindex="0"]'
function describe(el: Element) {
  const e = el as HTMLElement
  const label = (
    e.getAttribute('aria-label') ||
    e.getAttribute('placeholder') ||
    e.innerText ||
    e.getAttribute('title') ||
    e.getAttribute('name') ||
    e.tagName
  )
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 120)
  const dangerous =
    e.matches('input[type=password],input[type=file],input[type=hidden]') ||
    /password|one-time-code|cc-|senha|cartão|cvv|passcode|verification code|código de verificação/i.test(
      [label, e.getAttribute('autocomplete'), e.id, e.getAttribute('name')].join(' '),
    )
  const rect = e.getBoundingClientRect()
  return {
    label,
    kind: e.getAttribute('role') || e.tagName,
    href: e instanceof HTMLAnchorElement ? e.href : '',
    visible: rect.width > 0 && rect.height > 0 && getComputedStyle(e).visibility === 'visible',
    dangerous,
    editable:
      e.isContentEditable ||
      e.matches('textarea,input:not([type=checkbox],[type=radio],[type=submit],[type=button])'),
  }
}
type Target = { el: ElementHandle; info: ReturnType<typeof describe> }
export class WebActions {
  private current?: { page: Page; url: string; targets: Map<number, Target>; screen: string }
  private next = 0
  reset() {
    const old = this.current
    this.current = undefined
    for (const item of old?.targets.values() ?? []) void item.el.dispose().catch(() => {})
  }
  private async inspect(page: Page, w: Work) {
    this.reset()
    const url = site(page.url())
    const targets = new Map<number, Target>()
    const visible = await page.locator(query).evaluateAll((nodes) =>
      nodes
        .map((e, i) => ({ i, box: e.getBoundingClientRect() }))
        .filter(
          ({ box: b }) =>
            b.width > 0 &&
            b.height > 0 &&
            b.top < innerHeight &&
            b.bottom > 0 &&
            b.left < innerWidth &&
            b.right > 0,
        )
        .slice(0, 100)
        .map((x) => x.i),
    )
    const all = await page.$$(query)
    const keep = new Set(visible)
    const controls: { numero: number; tipo: string; nome: string }[] = []
    try {
      const infos = await Promise.all(visible.map((i) => all[i]?.evaluate(describe).catch(() => null)))
      for (const [j, i] of visible.entries()) {
        const info = infos[j]
        if (!info || !info.visible || info.dangerous) {
          keep.delete(i)
          continue
        }
        const numero = ++this.next
        targets.set(numero, { el: all[i], info })
        controls.push({ numero, tipo: info.kind, nome: info.label })
      }
      const screen = await page.locator('body').innerText({ timeout: 3500 })
      w.signal.throwIfAborted()
      check(page.url() === url, 'A página mudou. Leia novamente.')
      this.current = { page, url, targets, screen: screen.slice(0, 12000) }
      return { url, titulo: await page.title(), texto: screen.slice(0, 6000), elementos: controls }
    } finally {
      all.forEach((h, i) => {
        if (!keep.has(i) || this.current?.targets !== targets) void h.dispose().catch(() => {})
      })
    }
  }
  async run(p: Page, args: Record<string, unknown>, w: Work): Promise<Result> {
    const action = args.acao
    w.signal.throwIfAborted()
    if (action === 'abrir') {
      const url = site(args.url)
      this.reset()
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 })
    } else if (action === 'ler') {
      return this.inspect(p, w)
    } else if (action === 'rolar') {
      site(p.url())
      await p.mouse.wheel(0, args.direcao === 'cima' ? -580 : 580)
    } else {
      const before = this.current
      check(before && before.page === p && before.url === p.url(), 'Leia a página atual antes de agir.')
      const target = before.targets.get(Number(args.numero))
      const origin = new URL(before.url).hostname
      if (action === 'voltar') {
        await w.approve('Voltar no Chrome em ' + origin + '? Isso pode descartar edições.')
        check(before.url === p.url(), 'A página mudou. Leia novamente.')
        await p.goBack({ waitUntil: 'domcontentloaded', timeout: 10000 })
      } else {
        check(target, 'Elemento inválido ou antigo. Leia a página novamente.')
        const { el, info } = target
        const text = action === 'escrever' ? field(args.texto, 1500) : ''
        const key = action === 'tecla' ? field(args.tecla, 15) : ''
        if (action === 'escrever')
          check(info.editable && !/[\r\n]/.test(text), 'Use um campo de texto e uma única linha.')
        else if (action === 'tecla')
          check(
            ['Enter', 'Escape', 'Tab', 'ArrowDown', 'ArrowUp', 'Space'].includes(key),
            'Tecla não permitida.',
          )
        else check(action === 'clicar', 'Ação não permitida.')
        if (info.href) site(info.href)
        const description =
          action === 'escrever'
            ? 'Preencher com “' + text + '”'
            : action === 'tecla'
              ? 'Pressionar ' + key
              : 'Clicar'
        await w.approve(
          description +
            ' em “' +
            info.label +
            '” no site ' +
            origin +
            (info.href ? ' → ' + new URL(info.href).hostname : '') +
            '?',
        )
        const fresh = await el.evaluate(describe)
        const screen = (await p.locator('body').innerText()).slice(0, 12000)
        check(
          this.current === before &&
            p.url() === before.url &&
            JSON.stringify(fresh) === JSON.stringify(info) &&
            before.screen === screen &&
            (await el.isVisible()),
          'A página ou o destino mudou. Leia novamente e peça nova confirmação.',
        )
        w.signal.throwIfAborted()
        if (action === 'clicar') await el.click({ timeout: 1800 })
        else if (action === 'escrever') await el.fill(text, { timeout: 1800 })
        else await el.press(key, { timeout: 1800 })
      }
    }
    this.reset()
    await delay(350, undefined, { signal: w.signal })
    try {
      return { executado: true, ...(await this.inspect(p, w)) }
    } catch (e) {
      w.signal.throwIfAborted()
      return {
        executado: true,
        aviso: 'A página mudou após a ação. Não repita. Leia novamente para verificar.',
      }
    }
  }
}
