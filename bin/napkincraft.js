#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'

const app = fileURLToPath(new URL('../', import.meta.url))
const { version } = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
const args = process.argv.slice(2)
const win = process.platform === 'win32',
  mac = process.platform === 'darwin'
const desktop = args.includes('--desktop')
const home = homedir()
const base = win
  ? process.env.LOCALAPPDATA || join(home, 'AppData', 'Local')
  : mac
    ? join(home, 'Library', 'Application Support')
    : process.env.XDG_DATA_HOME || join(home, '.local', 'share')
process.env.NAPKIN_DATA = resolve(
  process.env.NAPKIN_DATA || join(base, win || mac ? 'Napkincraft' : 'napkincraft')
)
function openBrowser(url) {
  const [cmd, ...params] = win
    ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
    : [mac ? 'open' : 'xdg-open', url]
  const p = spawn(cmd, params, { detached: true, stdio: 'ignore', windowsHide: true })
  p.on('error', () => console.error('Open ' + url + ' in your browser.'))
  p.unref()
}
async function run() {
  for (let i = 0; i < args.length; i++) {
    const opt = args[i]
    if (opt === '--version' || opt === '-v') return console.log(version)
    if (opt === '--help' || opt === '-h')
      return console.log(
        'Napkincraft ' +
          version +
          '\nUsage: napkincraft [--port 4318] [--data-dir PATH] [--no-open] [--doctor]\nUse napkincraft-mcp for stdio. Press Ctrl+C to stop the server.'
      )
    if (opt === '--port' && args[i + 1]) process.env.PORT = args[++i]
    else if (opt === '--data-dir' && args[i + 1]) process.env.NAPKIN_DATA = resolve(args[++i])
    else if (!['--no-open', '--doctor', '--desktop'].includes(opt))
      throw Error('Unknown or incomplete option ' + opt + '. See --help.')
  }
  const port = Number(process.env.PORT || 4318)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Choose a port between 1 and 65535.')
  const url = 'http://127.0.0.1:' + port
  const launch = !args.includes('--no-open')
  const native = join(app, '..', 'cad', win ? 'solidcraft-cli.exe' : 'solidcraft-cli')
  if (
    !process.env.NAPKIN_SOLIDCRAFT &&
    existsSync(join(app, '..', 'runtime', win ? 'node.exe' : 'node')) &&
    existsSync(native)
  )
    process.env.NAPKIN_SOLIDCRAFT = native
  const cli = process.env.NAPKIN_SOLIDCRAFT || 'solidcraft-cli'
  if (!existsSync(join(app, 'dist', 'index.html')))
    throw Error('Missing UI. Run npm run build in the source checkout.')
  if (!args.includes('--doctor')) {
    const current = await fetch(url + '/health', {
      signal: AbortSignal.timeout(1800),
      redirect: 'error'
    }).catch(() => null)
    if (current) {
      if ((await current.text()).trim() !== 'Napkincraft')
        throw Error('Port ' + port + ' is in use. Try --port ' + (port + 1) + '.')
      if (args.includes('--data-dir'))
        throw Error('Napkincraft already occupies this port. Choose another port for separate data.')
      if (launch) openBrowser(url)
      return console.log('Already running at ' + url)
    }
  }
  const cad = spawnSync(cli, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 16000 })
  if (cad.status !== 0)
    throw Error(
      'SolidCraft CLI is missing or could not run. Install solidcraft-cli or set NAPKIN_SOLIDCRAFT to its absolute path.'
    )
  if (args.includes('--doctor'))
    return console.log(
      'Napkincraft ' +
        version +
        '\nNode ' +
        process.version +
        '\n' +
        cad.stdout.trim() +
        '\nData ' +
        process.env.NAPKIN_DATA
    )
  if (desktop) process.env.NAPKIN_IDLE = '300'
  const { ready } = await import('../server.js')
  await ready
  if (launch) openBrowser(url)
}
run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
  if (desktop) {
    mkdirSync(process.env.NAPKIN_DATA, { recursive: true, mode: 0o700 })
    const file = join(process.env.NAPKIN_DATA, 'startup-error.txt')
    writeFileSync(file, 'Napkincraft could not start.\n' + e.message + '\n', { mode: 0o600 })
    if (!win) spawn(mac ? 'open' : 'xdg-open', [file], { stdio: 'ignore' }).on('error', () => {})
  }
})
