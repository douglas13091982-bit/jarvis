const { execFileSync } = require('node:child_process')
const path = require('node:path')
const { mkdirSync } = require('node:fs')
if (process.platform === 'win32') {
  mkdirSync('dist-electron', { recursive: true })
  const compiler = path.join(
    process.env.SystemRoot,
    'Microsoft.NET',
    'Framework64',
    'v4.0.30319',
    'csc.exe',
  )
  execFileSync(
    compiler,
    [
      '/nologo',
      '/optimize+',
      '/platform:x64',
      '/r:System.Drawing.dll',
      '/r:System.Windows.Forms.dll',
      '/out:' + path.resolve('dist-electron', 'JarvisOperator.exe'),
      path.join(__dirname, 'Operator.cs'),
    ],
    { stdio: 'inherit' },
  )
  const result = execFileSync(path.resolve('dist-electron/JarvisOperator.exe'), [], {
    input: 'test\n',
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.trim() !== '1279') throw Error('Falhou o teste de coordenadas')
  console.log('Operador compilado. Teste de coordenadas OK, sem mover o mouse.')
}
