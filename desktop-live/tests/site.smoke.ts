import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium, type Browser } from 'playwright-core'
import { chromePath } from '../electron/browser.ts'
import { ClaudeOutput, scaffold, Preview } from '../electron/projects.ts'
const dir = mkdtempSync(path.join(tmpdir(), 'jarvis-preview-'))
const preview = new Preview()
let browser: Browser | undefined
try {
  const fake = new ClaudeOutput()
  fake.line(
    JSON.stringify({
      type: 'result',
      subtype: 'success',
      result:
        '<<<TSX>>>import React from "react"; export default function App(){return <h1>Café Aurora</h1>}<<<CSS>>>h1{color:#814501}<<<FIM>>>',
    }),
    () => {},
  )
  scaffold(path.resolve('site-kit'), dir, 'Aurora', fake.files())
  const npm =
    process.platform === 'win32'
      ? path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
      : process.env.npm_execpath || '/usr/local/lib/node_modules/npm/bin/npm-cli.js'
  execFileSync(
    process.execPath,
    [npm, 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'],
    { cwd: dir, stdio: 'inherit' },
  )
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' })
  const url = await preview.open(dir)
  browser = await chromium.launch({
    executablePath: process.platform === 'linux' ? '/tmp/chromium' : chromePath(),
    headless: true,
    args: process.platform === 'linux' ? ['--no-sandbox'] : [],
  })
  const page = await browser.newPage()
  page.on('console', (m) => console.log(m.text().slice(0, 180)))
  await page.goto(url)
  assert.equal(await page.locator('h1').innerText({ timeout: 6000 }), 'Café Aurora')
  assert.equal(
    await page.locator('h1').evaluate((el) => getComputedStyle(el).color),
    'rgb(129, 69, 1)',
  )
  assert.equal((await fetch(new URL('../package.json', url))).status, 404)
  assert.equal((await fetch(url, { method: 'POST' })).status, 404)
  console.log(
    'SITE OK - React, Vite e CSS no Chrome, apenas arquivos compilados. Claude não foi executado.',
  )
  writeFileSync(
    path.join(dir, 'src/App.tsx'),
    'import text from "../package.json";export default function App(){return <p>{text.name}</p>}',
  )
  assert.throws(() => execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'pipe' }))
  console.log('Importação de arquivo fora da lista bloqueada.')
} finally {
  await browser?.close()
  preview.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
