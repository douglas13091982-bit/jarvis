const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const cache = process.env.RUNNER_TOOL_CACHE
const dir = cache && path.join(cache, 'Python')
const v = dir && fs.existsSync(dir) && fs.readdirSync(dir).find((s) => /^3\.13\.\d+$/.test(s))
execFileSync(
  v ? path.join(dir, v, 'x64', 'python.exe') : 'py',
  [...(v ? [] : ['-3.13']), 'local/prepare.py'],
  { stdio: 'inherit' },
)
