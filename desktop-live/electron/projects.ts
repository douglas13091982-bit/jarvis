import { spawn } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  copyFileSync,
  lstatSync,
  constants,
} from 'node:fs'
import { createInterface } from 'node:readline'
import path from 'node:path'
import { check, field, fileName, Refusal } from './policy.ts'
import type { Organizer } from './organizer.ts'
import type { Notice } from './desk.ts'
type Log = (s: string, kind: 'work' | 'done' | 'error') => void
export function cleanProject(input: unknown) {
  const v = field(input, 65)
  check(!v.includes('.') && !v.trim().startsWith('-'), 'Use apenas o nome do projeto.')
  return fileName(v).slice(0, -4).trim().replace(/ +/g, '-')
}
export function projectEnv(input: NodeJS.ProcessEnv, claude: boolean) {
  const env: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(input)) {
    if (
      /^(?:PATH|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|USERNAME|LOCALAPPDATA|APPDATA|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMDATA|TEMP|TMP|LANG|SYSTEMDRIVE|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$/i.test(
        k,
      ) ||
      (claude &&
        /^(?:ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN|CLAUDE_CONFIG_DIR|CLAUDE_CODE_GIT_BASH_PATH)$/i.test(
          k,
        ))
    )
      env[k] = v
  }
  return env
}
export const claudeArgs = [
  '-p',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
  '--restricted',
  '--tools',
  '',
  '--strict-mcp-config',
  '--no-session-persistence',
  '--disable-slash-commands',
  '--permission-mode',
  'dontAsk',
  '--settings',
  JSON.stringify({ disableAllHooks: true }),
]
function locate() {
  const paths = (process.env.PATH || '')
    .split(path.delimiter)
    .map((d) => d.replace(/^"|"$/g, ''))
    .filter((d) => path.isAbsolute(d) && !d.startsWith('\\\\'))
  const nodeDir = paths.find(
    (d) =>
      existsSync(path.join(d, 'node.exe')) &&
      existsSync(path.join(d, 'node_modules', 'npm', 'bin', 'npm-cli.js')),
  )
  check(nodeDir, 'Instale o Node.js 24 com npm e reinicie o Jarvis.')
  const exe = [path.join(process.env.USERPROFILE || '', '.local', 'bin'), ...paths]
    .map((d) => path.join(d, 'claude.exe'))
    .find(existsSync)
  check(exe, 'Instale a versão nativa do Claude Code, entre na sua conta e reinicie o Jarvis.')
  return {
    node: path.join(nodeDir, 'node.exe'),
    npm: path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    exe,
  }
}
export class ClaudeOutput {
  private content = ''
  private previous = ''
  private started = false
  private success = false
  private units = 0
  line(line: string, log: Log) {
    this.units += line.length
    check(this.units < 5000000, 'Resposta do Claude Code muito grande.')
    let event
    try {
      event = JSON.parse(line)
    } catch {
      return
    }
    if (event.type === 'system' && event.subtype === 'init') log('Claude Code conectado', 'work')
    if (event.type === 'stream_event' && event.event?.delta?.type === 'text_delta') {
      const text = event.event.delta.text
      if (!this.started) {
        log('Claude Code · escrevendo App.tsx', 'work')
        this.started = true
      }
      this.previous += text
      if (this.previous.includes('<<<CSS>>>') && this.previous.length > 0) {
        log('Claude Code · preparando style.css', 'work')
        this.previous = ''
      }
      this.previous = this.previous.slice(-20)
    }
    if (event.type === 'result') {
      this.success = event.subtype === 'success' && !event.is_error
      this.content = typeof event.result === 'string' ? event.result : ''
    }
  }
  files() {
    check(this.success, 'Claude Code não concluiu. Confira versão, login e cota.')
    const parts = this.content.match(/<<<TSX>>>([\s\S]+?)<<<CSS>>>([\s\S]+?)<<<FIM>>>/)
    check(
      parts &&
        parts[1].includes('export default') &&
        parts[1].length < 180000 &&
        parts[2].length < 120000,
      'O Claude Code não entregou os dois arquivos completos. Tente novamente.',
    )
    return { tsx: parts[1].trim(), css: parts[2].trim() }
  }
}
export function scaffold(
  kit: string,
  dir: string,
  name: string,
  files: { tsx: string; css: string },
) {
  const title = cleanProject(name).replaceAll('-', ' ')
  mkdirSync(path.join(dir, 'src'))
  for (const f of ['build.mjs', 'package.json', 'package-lock.json'])
    copyFileSync(path.join(kit, f), path.join(dir, f), constants.COPYFILE_EXCL)
  const write = (f: string, text: string) => writeFileSync(path.join(dir, f), text, { flag: 'wx' })
  write('src/App.tsx', files.tsx)
  write('src/style.css', files.css)
  write(
    'index.html',
    '<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      title +
      '</title></head><body style="margin:0"><div id="root"></div></body></html>',
  )
  write('.gitignore', 'node_modules/\ndist/\n.env\n')
}
function run(
  command: string,
  args: string[],
  cwd: string,
  signal: AbortSignal,
  prompt: string,
  log: Log,
) {
  signal.throwIfAborted()
  return new Promise<ClaudeOutput>((resolve, reject) => {
    const result = new ClaudeOutput()
    const child = spawn(command, args, {
      cwd,
      shell: false,
      windowsHide: true,
      env: projectEnv(process.env, !!prompt),
      stdio: 'pipe',
    })
    let failure: Error | undefined
    const kill = () => {
      if (!child.pid || child.exitCode !== null) return
      if (process.platform === 'win32') {
        const stop = spawn(
          path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
          ['/PID', String(child.pid), '/T', '/F'],
          { windowsHide: true, shell: false, stdio: 'ignore' },
        )
        stop.on('error', () => child.kill())
        stop.on('exit', (code) => {
          if (code && child.exitCode === null) child.kill()
        })
      } else child.kill()
    }
    const timeout = setTimeout(() => {
      failure = new Refusal('Tempo esgotado ao criar o projeto.')
      kill()
    }, 480000)
    signal.addEventListener('abort', kill, { once: true })
    child.stdin.on('error', () => {})
    child.stderr.resume()
    if (prompt)
      createInterface({ input: child.stdout }).on('line', (line) => {
        if (!failure && !signal.aborted)
          try {
            result.line(line, log)
          } catch (e) {
            failure = e as Error
            kill()
          }
      })
    else child.stdout.resume()
    child.once('error', () => {
      failure = new Refusal('Não consegui iniciar ' + path.basename(command) + '.')
    })
    child.once('close', (code) => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', kill)
      if (signal.aborted) return reject(signal.reason)
      if (failure) return reject(failure)
      if (code !== 0)
        return reject(
          new Refusal(
            prompt
              ? 'O Claude Code falhou. Atualize o aplicativo e confira o login e a cota.'
              : args.includes('ci')
                ? 'Não consegui instalar as dependências. Verifique o npm e a internet.'
                : 'A compilação do site falhou. Os arquivos ficaram na pasta do projeto.',
          ),
        )
      resolve(result)
    })
    child.stdin.end(prompt)
  })
}
// Expose only two checked build outputs, never a directory or a user-supplied path.
export class Preview {
  private server?: Server
  private content = new Map<string, { mime: string; data: Buffer }>()
  private url = ''
  async open(folder: string) {
    const dist = path.join(folder, 'dist')
    check(lstatSync(dist).isDirectory(), 'Build inválido.')
    const token = randomUUID()
    const root = '/' + token + '/'
    const files = new Map<string, { mime: string; data: Buffer }>()
    for (const [name, mime] of [
      ['index.html', 'text/html'],
      ['site.js', 'application/javascript'],
    ]) {
      const file = path.join(dist, name)
      const st = lstatSync(file)
      check(st.isFile() && st.nlink === 1 && st.size > 0 && st.size < 5000000, 'Build incompleto.')
      files.set(root + name, { mime, data: readFileSync(file) })
    }
    if (!this.server) {
      const server = createServer((req, res) => {
        const item = this.content.get(req.url || '')
        if (!item || req.headers.host !== this.url || !['GET', 'HEAD'].includes(req.method || '')) {
          res.writeHead(404)
          res.end()
          return
        }
        res.writeHead(200, {
          'Content-Type': item.mime + '; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy':
            "sandbox allow-scripts; default-src 'none'; script-src http://" +
            this.url +
            "; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        })
        res.end(item.data)
      })
      this.server = server
      await new Promise<void>((ok, fail) => {
        server.once('error', fail)
        server.listen(0, '127.0.0.1', ok)
      })
      const addr = server.address()
      check(addr && typeof addr === 'object', 'Servidor local indisponível.')
      this.url = '127.0.0.1:' + addr.port
    }
    this.content = files
    return 'http://' + this.url + root + 'index.html'
  }
  close() {
    this.server?.close()
    this.server?.closeAllConnections()
    this.server = undefined
    this.content.clear()
  }
}
export class Projects {
  private controller?: AbortController
  private preview = new Preview()
  private options: {
    desk: Organizer
    kit: string
    log: Log
    notify: (n: Notice) => void
    open: (url: string, signal: AbortSignal) => Promise<void>
  }
  constructor(options: Projects['options']) {
    this.options = options
  }
  get busy() {
    return !!this.controller
  }
  stop() {
    this.controller?.abort()
  }
  close() {
    this.stop()
    this.preview.close()
  }
  start(name: string, brief: string) {
    check(!this.busy, 'Já há um projeto em andamento.')
    const executables = locate()
    const dir = path.join(this.options.desk.dir('projects'), cleanProject(name))
    check(!existsSync(dir), 'Esse projeto já existe. Escolha outro nome.')
    mkdirSync(dir)
    const ctl = (this.controller = new AbortController())
    const { log, notify } = this.options
    const finish = (message: string, ok: boolean) => {
      this.controller = undefined
      log(message, ok ? 'done' : 'error')
      if (!ctl.signal.aborted)
        notify({ label: message, prompt: 'Aviso do sistema. Diga apenas esta frase: ' + message })
    }
    void this.build(executables, dir, name, brief, ctl.signal)
      .then(() => {
        ctl.signal.throwIfAborted()
        finish('O site ' + name + ' ficou pronto e abriu no Chrome do Jarvis.', true)
      })
      .catch((e) =>
        finish(
          ctl.signal.aborted
            ? 'Projeto interrompido.'
            : e instanceof Refusal
              ? e.message
              : 'Falha ao criar o projeto. Confira a pasta de projetos.',
          false,
        ),
      )
  }
  private async build(
    bin: ReturnType<typeof locate>,
    dir: string,
    name: string,
    brief: string,
    signal: AbortSignal,
  ) {
    const { log, open, kit } = this.options
    log('Claude Code · criando ' + name, 'work')
    const prompt =
      'Crie um site completo, responsivo, acessível e bonito em React, Vite e TypeScript, em português brasileiro. Não execute ferramentas. Use somente React com export default App. Sem dependências externas, imports de CSS, acesso a disco, rede ou URLs externas. Use SVG inline e CSS para imagens. O aplicativo grava e compila os arquivos. Responda sem cercas de Markdown no formato exato: <<<TSX>>> seguido do código App.tsx, <<<CSS>>> seguido de todo o CSS separado, e finalize com <<<FIM>>>. Nome e briefing: ' +
      JSON.stringify({ name, brief })
    const output = await run(bin.exe, claudeArgs, dir, signal, prompt, log)
    signal.throwIfAborted()
    log('Salvando App.tsx e style.css', 'work')
    scaffold(kit, dir, name, output.files())
    log('Instalando React e Vite', 'work')
    await run(
      bin.node,
      [bin.npm, 'ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund'],
      dir,
      signal,
      '',
      log,
    )
    log('Compilando o site com Vite', 'work')
    await run(bin.node, ['build.mjs'], dir, signal, '', log)
    signal.throwIfAborted()
    const url = await this.preview.open(dir)
    signal.throwIfAborted()
    try {
      await open(url, signal)
    } catch {
      throw new Refusal(
        'Site gerado. Não consegui abrir a prévia no Chrome. Confira a pasta de projetos.',
      )
    }
  }
}
