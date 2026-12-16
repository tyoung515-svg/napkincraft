import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname, join } from 'node:path'
import { connections } from './connections.js'
import { askBob } from './bob.js'
import { workspace } from './workspace.js'
import { handleMcp } from './mcp.js'
const here = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.PORT || 4318)
const host = '127.0.0.1:' + port
const root = process.env.NAPKIN_DATA || join(here, '.data')
const accounts = await connections(root, fetch, port)
const bobURL =
  process.env.NAPKIN_BOB_MCP || (await readFile(join(root, 'bob-url'), 'utf8').catch(() => '')).trim()
const ws = await workspace(root, undefined, {
  available: (mode) =>
    mode === 'bob'
      ? !!bobURL
      : typeof mode === 'string' && mode.startsWith('ai:') && !accounts.get(mode.slice(3)).locked,
  label: (mode) => accounts.get(mode.slice(3)).label,
  ask: (mode, prompt, image) =>
    mode === 'bob' ? askBob(bobURL, prompt) : accounts.ask(mode.slice(3), prompt, image)
})
function publicState(state) {
  return {
    ...state,
    connections: accounts.list(),
    bobAvailable: !!bobURL,
    hfConfigured: !!process.env.NAPKIN_HF_CLIENT_ID
  }
}
const types = {
  '.zip': 'application/zip',
  '.png': 'image/png',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml'
}
let lastActivity = Date.now()
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
  )
  const send = (data, type = 'application/json') => {
    res.setHeader('Content-Type', type)
    res.end(data)
  }
  try {
    const callbackUrl = new URL(req.url, 'http://' + host)
    if (
      req.method === 'GET' &&
      ((callbackUrl.pathname === '/auth/callback' && req.headers.host === host) ||
        (callbackUrl.pathname === '/openrouter/callback' && req.headers.host === 'localhost:' + port))
    ) {
      res.setHeader('Referrer-Policy', 'no-referrer')
      const ok = await accounts.callback(callbackUrl)
      return send(
        ok
          ? 'Sign-in complete. Return to Napkincraft to select your model.'
          : 'Sign-in was canceled or expired. Return to Napkincraft and try again.',
        'text/plain; charset=utf-8'
      )
    }
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host)) {
      res.writeHead(403).end()
      return
    }
    lastActivity = Date.now()
    const url = new URL(req.url, 'http://' + host),
      path = url.pathname
    if (req.method === 'POST') {
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw Error('JSON required.')
      let bytes = 0,
        chunks = []
      for await (const chunk of req) {
        if ((bytes += chunk.length) > 8 * 1024 * 1024) throw Error('Sketch is too large.')
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks))
      if (path === '/measure') return send(JSON.stringify(await ws.measure(body.key, body.groups)))
      if (path === '/connections') {
        if (body.token !== ws.token()) throw Error('Refresh the project and try again.')
        const result = await accounts.manage(body)
        return send(JSON.stringify({ ...result, connections: accounts.list() }))
      }
      if (path === '/mcp') return await handleMcp(ws, req, res, body)
      if (
        path === '/api' &&
        [
          'import',
          'mug',
          'square',
          'paint',
          'clamp',
          'new',
          'rename',
          'switch',
          'restore',
          'send',
          'mode',
          'cancel',
          'retry'
        ].includes(body.action)
      )
        return send(JSON.stringify(publicState(await ws.update(body))))
    }
    if (req.method !== 'GET' || path === '/mcp') return res.writeHead(405).end()
    if (path === '/api') return send(JSON.stringify(publicState(ws.view())))
    if (path === '/health') return send('Napkincraft', 'text/plain')
    if (path === '/token') return send(ws.token(), 'text/plain')
    const [, kind, key, format] = path.split('/')
    if (kind === 'topology') return send(JSON.stringify(await ws.topology(key)))
    if (kind === 'model') return send(await ws.file(key, format), 'application/octet-stream')
    if (kind === 'picture') return send(await ws.picture(key), 'image/png')
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (!types[extname(file)] || file.includes('..')) return res.writeHead(404).end()
    send(await readFile(join(here, 'dist', file)), types[extname(file)])
  } catch (e) {
    if (!res.headersSent) {
      res.statusCode = 400
      send(JSON.stringify({ error: e.message }))
    } else res.end()
  }
})
export const ready = new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(port, '127.0.0.1', () => {
    console.log('Napkincraft  http://' + host + '\nMCP          http://' + host + '/mcp')
    resolve()
  })
})
// Desktop shortcuts start a background process. Active tabs poll /token.
if (Number(process.env.NAPKIN_IDLE) > 0)
  setInterval(() => {
    if (Date.now() - lastActivity > Number(process.env.NAPKIN_IDLE) * 1000)
      server.close(() => process.exit(0))
  }, 15000).unref()
await ready
