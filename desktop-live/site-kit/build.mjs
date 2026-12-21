import { build } from 'vite'
import { build as bundle } from 'esbuild'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

// Only trusted files enter Vite's plugin/config pipeline. TSX is data to the compiler,
// CSS is injected as text in the browser. Neither is executed by Node.
const app = path.resolve('src/App.tsx')
const css = await readFile('src/style.css', 'utf8')
const source = [
  "import React from 'react'",
  "import {createRoot} from 'react-dom/client'",
  "import App from './src/App.tsx'",
  "const style=document.createElement('style')",
  'style.textContent=' + JSON.stringify(css),
  'document.head.appendChild(style)',
  "createRoot(document.getElementById('root')).render(React.createElement(App))",
].join('\n')
const compiled = await bundle({
  stdin: { contents: source, resolveDir: process.cwd(), sourcefile: 'bootstrap.js' },
  bundle: true,
  jsx: 'automatic',
  format: 'iife',
  platform: 'browser',
  write: false,
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'imports-do-site',
      setup(b) {
        b.onLoad({ filter: /App\.tsx$/ }, async (args) => {
          if (args.path !== app) throw Error('Entrada inesperada')
          const contents = await readFile(app, 'utf8')
          if (/\b(?:import|require)\s*\(/.test(contents))
            throw Error('Importação dinâmica indisponível')
          return { contents, loader: 'tsx', resolveDir: path.dirname(app) }
        })
        b.onResolve({ filter: /.*/ }, (args) => {
          if (args.importer === app && !['react', 'react/jsx-runtime'].includes(args.path))
            throw Error('Importe apenas React')
        })
      },
    },
  ],
})
await build({
  configFile: false,
  base: './',
  publicDir: false,
  envFile: false,
  plugins: [
    {
      name: 'site-jarvis',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'site.js',
          source: compiled.outputFiles[0].contents,
        })
      },
      transformIndexHtml() {
        return [{ tag: 'script', attrs: { defer: true, src: './site.js' }, injectTo: 'body' }]
      },
    },
  ],
  build: { emptyOutDir: false },
})
