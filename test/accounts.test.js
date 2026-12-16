import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { connections } from '../connections.js'
import { build, compile } from '../cad.js'
import { clampingSquare } from '../src/design.js'

async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'napkin-account-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}
const sample = {
  label: 'Test',
  model: 'mock-model',
  base: 'https://provider.invalid/v1/',
  key: 'inert-test-key'
}
test('Keys are private, session entries expire and encrypted profiles survive restart locked', async (t) => {
  const folder = await temp(t)
  const send = async (url, opts) => {
    assert.equal(url, 'https://provider.invalid/v1/chat/completions')
    assert.equal(opts.headers.authorization, 'Bearer ' + sample.key)
    assert.equal(opts.redirect, 'error')
    assert.equal(JSON.parse(opts.body).model, 'mock-model')
    return Response.json({ choices: [{ message: { content: 'ok' } }] })
  }
  const a = await connections(folder, send)
  await a.manage({ action: 'add', input: sample })
  const password = 'long test passphrase'
  const { id } = await a.manage({ action: 'add', input: { ...sample, password } })
  assert.equal(a.list().length, 2)
  const output =
    JSON.stringify(a.list()) + (await readFile(join(folder, 'connections', id + '.json'), 'utf8'))
  for (const secret of [password, sample.key]) assert.ok(!output.includes(secret))
  const b = await connections(folder, send)
  assert.equal(b.list().length, 1)
  await assert.rejects(b.ask(id, 'test'), /Unlock/)
  await assert.rejects(b.manage({ action: 'unlock', id, password: 'wrong' }), /Cannot unlock/)
  await b.manage({ action: 'unlock', id, password })
  assert.equal(await b.ask(id, 'test'), 'ok')
  await b.manage({ action: 'remove', id })
  assert.deepEqual((await connections(folder)).list(), [])
  for (const base of [
    'http://public.invalid/v1',
    'https://a:b@provider.invalid',
    'https://provider.invalid?key=a'
  ]) {
    await assert.rejects(a.manage({ action: 'add', input: { ...sample, base } }))
  }
})
test('Mock device authorization keeps device credentials and access tokens off the browser', async (t) => {
  const folder = await temp(t)
  const start = Date.now()
  t.mock.method(Date, 'now', () => start)
  const a = await connections(folder, async (url, { body, headers }) => {
    if (url.endsWith('/device')) {
      assert.equal(body.get('scope'), 'inference-api')
      return Response.json({
        device_code: 'private-device',
        user_code: 'public-code',
        verification_uri: 'https://huggingface.co/activate',
        interval: 5
      })
    }
    if (url.endsWith('/token')) {
      assert.equal(body.get('device_code'), 'private-device')
      return Response.json({ access_token: 'mock-grant' })
    }
    assert.equal(url, 'https://router.huggingface.co/v1/chat/completions')
    assert.equal(headers.authorization, 'Bearer mock-grant')
    return Response.json({ choices: [{ message: { content: 'ok' } }] })
  })
  const r = await a.manage({
    action: 'begin',
    input: { label: 'HF', model: 'example', client: 'public-test' }
  })
  assert.ok(!JSON.stringify(r).includes('private-device'))
  assert.equal((await a.manage({ action: 'poll', id: r.flow })).interval, 5)
  Date.now.mock.mockImplementation(() => start + 6000)
  const { id } = await a.manage({ action: 'poll', id: r.flow })
  assert.ok(!JSON.stringify(a.list()).includes('mock-grant'))
  assert.equal(await a.ask(id, 'test'), 'ok')
})
test('Corner jig has two perpendicular reference faces and a watertight STL', async (t) => {
  const folder = await temp(t)
  const [part] = await build(folder, compile(clampingSquare))
  const mesh = await readFile(join(folder, 'model.stl'))
  const edges = new Map(),
    areas = [0, 0]
  for (let i = 84; i < mesh.length; i += 50) {
    const pts = Array.from({ length: 3 }, (_, p) =>
      [0, 1, 2].map((k) => mesh.readFloatLE(i + 12 + p * 12 + k * 4))
    )
    for (let k = 0; k < 3; k++) {
      const pair = [pts[k].join(','), pts[(k + 1) % 3].join(',')].sort().join('|')
      edges.set(pair, (edges.get(pair) || 0) + 1)
    }
    for (const k of [0, 1])
      if (pts.every((v) => Math.abs(v[k] + 60) < 0.0001)) {
        const [a, b, c] = pts
        areas[k] +=
          Math.abs((b[1 - k] - a[1 - k]) * (c[2] - a[2]) - (c[1 - k] - a[1 - k]) * (b[2] - a[2])) / 2
      }
  }
  assert.ok([...edges.values()].every((n) => n === 2))
  assert.ok(areas.every((area) => area > 100 * 22))
  assert.deepEqual(
    part.bbox.max.map((x, i) => Math.round(x - part.bbox.min[i])),
    [120, 120, 24]
  )
})
