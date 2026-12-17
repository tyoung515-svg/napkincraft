// Exercise a packaged runtime outside the checkout with a fresh project.
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
const root = resolve(process.argv[2])
const base = process.platform === 'darwin' ? join(root, 'Contents', 'Resources') : root
const exe = join(base, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node')
const cli = join(base, 'app', 'bin', 'napkincraft.js')
const data = await mkdtemp(join(tmpdir(), 'napkin package '))
const port = '14561',
  url = 'http://127.0.0.1:' + port
const env = { ...process.env, NAPKIN_DATA: data }
for (const key of ['NAPKIN_SOLIDCRAFT', 'NAPKIN_BOB_MCP', 'NAPKIN_HF_CLIENT_ID', 'NAPKIN_IDLE'])
  delete env[key]
assert.match(execFileSync(exe, [cli, '--doctor'], { env, encoding: 'utf8' }), /solidcraft-cli 0\.66\.0/)
const child = spawn(exe, [cli, '--no-open', '--port', port], { env, cwd: data, stdio: 'inherit' })
const exit = once(child, 'exit')
try {
  // Allow for the 90-second first sample build and runtime startup.
  const deadline = Date.now() + 120000
  for (;;) {
    if (child.exitCode !== null || child.signalCode) throw Error('Server exited before startup.')
    if (Date.now() > deadline) throw Error('Packaged server did not become ready in 120 seconds.')
    if ((await fetch(url + '/health', { signal: AbortSignal.timeout(2000) }).catch(() => null))?.ok) break
    await delay(200)
  }
  const page = await (await fetch(url)).text()
  assert.ok(page.includes('Napkincraft'))
  const before = await (await fetch(url + '/api')).json()
  assert.equal(before.versions.length, 1)
  assert.equal(before.connections.length, 0)
  assert.equal(before.bobAvailable, false)
  assert.equal(before.mode, 'local')
  const resp = await fetch(url + '/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'square', token: before.token })
  })
  const after = await resp.json()
  assert.ok(resp.ok, after.error)
  assert.ok(after.versions[0].bodies[0].volume_mm3 > 0)
  const step = await fetch(url + '/model/' + after.current + '/step')
  assert.ok(step.ok && (await step.text()).includes('ISO-10303-21'))
  console.log('Packaged UI, new workspace, jig and STEP export passed')
} finally {
  child.kill()
  await exit
  await rm(data, { recursive: true, force: true, maxRetries: 5 })
}
