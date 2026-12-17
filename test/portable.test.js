import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { workspace } from '../workspace.js'
import { sampleMug } from '../src/planner.js'
import { connections } from '../connections.js'
import { build, compile, exportFile } from '../cad.js'

async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'napkin-transfer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}
const encoded = (x) => Buffer.from(JSON.stringify(x)).toString('base64')
const change = (w, action, args = {}) => w.update({ action, token: w.token(), ...args })
const load = (w, name, data) => change(w, 'import', { file: { name, data } })
const png = 'data:image/png;base64,QUJD'
const send = (w, text, options = {}) =>
  change(w, 'send', { request: { intent: 'build', text, image: png, strokes: [], ...options } })
const block = { shape: 'box', width: 60, depth: 50, height: 40, features: [] }
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.001, a + ' vs ' + b)
test('Android mug translates into native sweep and survives edits, restart and exchange', async (t) => {
  const root = await temp(t)
  let w = await workspace(root)
  const colors = [{ body: 'Part', color: '#f5bb20' }]
  const p = await load(w, 'Mug.json', encoded({ design: sampleMug, colors }))
  const v = p.versions[0]
  close(v.bodies[0].bbox.min[0], -76)
  close(v.bodies[0].bbox.max[0], 42)
  assert.equal(v.colors[0].color, colors[0].color)
  assert.ok((await w.inspect(0)).data.commands.some((c) => c.command === 'solid.sweep'))
  assert.deepEqual(JSON.parse(await w.file(v.id, 'portable')), { design: sampleMug, colors })
  const next = await send(w, 'move handle to right')
  close(next.versions[1].bodies[0].bbox.max[0], 76)
  w = await workspace(root)
  assert.equal(w.view().current, next.current)
  assert.deepEqual(JSON.parse(await w.file(next.current, 'portable')).design.ops[0].side, 'right')
  await assert.rejects(load(w, 'bad.json', encoded({ ...block, ops: [{ op: 'invalid' }] })), /Unknown/)
  assert.equal(w.view().current, next.current)
  const step = await w.file(v.id, 'step')
  const imported = await load(w, 'Saved.step', step.toString('base64'))
  close(imported.versions[0].bodies[0].bbox.min[0], -76)
  assert.throws(() => w.file(imported.current, 'portable'), /STEP/)
})
test('STL and STEP are fixed sources. Side holes stay editable through reload and painting', async (t) => {
  const root = await temp(t)
  const w = await workspace(root)
  const b = await load(w, 'Plate.json', encoded(block))
  const files = await Promise.all(['stl', 'step'].map((ext) => w.file(b.current, ext)))
  for (const [i, file] of files.entries()) {
    const p = await load(w, i ? 'Plate.stp' : 'Plate.stl', file.toString('base64'))
    close(p.versions[0].bodies[0].volume_mm3, 120000)
    const q = await send(w, '8 mm hole', {
      strokes: [{ tool: 'circle', hit: [30, 0, 20], normal: [1, 0, 0], points: [[0, 0]] }]
    })
    close(q.versions[1].bodies[0].volume_mm3, 120000 - 60 * 16 * Math.PI)
    const r = await change(w, 'paint', { colors: [{ body: q.versions[1].bodies[0].name, color: '#ffaa00' }] })
    close(r.versions[2].bodies[0].volume_mm3, 120000 - 60 * 16 * Math.PI)
    assert.equal((await workspace(root)).view().current, r.current)
    await assert.rejects(send(w, 'make it taller'), /fixed/)
    assert.equal(w.view().current, r.current)
    const top = await send(w, '8 mm hole', {
      strokes: [{ tool: 'circle', hit: [15, 15, 40], normal: [0, 0, 1], points: [[15, 15]] }]
    })
    close(top.versions[3].bodies[0].volume_mm3, 120000 - 100 * 16 * Math.PI)
    assert.deepEqual(await readFile(join(root, p.source, i ? 'source.step' : 'part.stl')), file)
    await change(w, 'restore', { key: p.current })
    assert.equal(w.view().versions.length, 4)
    close(w.view().versions[0].bodies[0].volume_mm3, 120000)
  }
})
test('Center hole uses the imported bounds, including a displaced file origin, and replays on retry', async (t) => {
  const w = await workspace(await temp(t))
  const dir = await temp(t)
  await build(dir, {
    commands: [{ command: 'solid.box', params: { corner: [90, -130, 50], length: 60, width: 50, height: 40 } }]
  })
  for (const ext of ['step', 'stl']) {
    const file = await exportFile(dir, ext)
    const p = await load(w, 'Offset.' + ext, file.toString('base64'))
    const q = await send(w, 'center hole 8 mm')
    close(q.versions[1].bodies[0].volume_mm3, 120000 - 40 * 16 * Math.PI)
    assert.deepEqual(q.versions[1].design.ops[0].at, [120, -105, 70])
    const r = await change(w, 'retry', { key: q.messages.find((m) => m.role === 'user').key })
    assert.equal(r.versions[2].parent, p.current)
    close(r.versions[2].bodies[0].volume_mm3, q.versions[1].bodies[0].volume_mm3)
  }
})
test('Portable profiles, side tools, patterns and edge groups use native commands', async (t) => {
  for (const [d, expected] of [
    [{ shape: 'sphere', width: 20 }, (4000 * Math.PI) / 3],
    [
      {
        shape: 'revolve',
        profile: [
          [0, 0],
          [42, 0],
          [42, 90],
          [38, 90],
          [38, 6],
          [0, 6]
        ]
      },
      Math.PI * (42 * 42 * 90 - 38 * 38 * 84)
    ],
    [
      {
        shape: 'loft',
        sections: [
          { shape: 'disc', width: 40, z: 0 },
          { shape: 'disc', width: 20, z: 50 }
        ]
      },
      (Math.PI * 50 * 700) / 3
    ],
    [
      {
        ...block,
        ops: [
          {
            op: 'subtract',
            shape: 'disc',
            width: 8,
            at: [15, 0, 0],
            through: true,
            repeat: { count: 4, angle: 90 }
          }
        ]
      },
      120000 - 4 * 40 * 16 * Math.PI
    ],
    [
      {
        ...block,
        ops: [{ op: 'subtract', shape: 'disc', width: 8, at: [0, 0, 20], through: true, axis: [1, 0.5, 0] }]
      },
      120000 - Math.hypot(60, 30) * 16 * Math.PI
    ],
    [{ ...block, ops: [{ op: 'shell', size: 3, target: 'top' }] }, 120000 - 54 * 44 * 37],
    [{ ...block, ops: [{ op: 'fillet', target: 'vertical', size: 2 }] }, 120000 - 40 * (16 - Math.PI * 4)]
  ]) {
    const [body] = await build(await temp(t), compile(d))
    close(body.volume_mm3, expected)
  }
})
test('Explicit one-turn photo sharing for direct vision and MCP. No images in text history', async (t) => {
  const root = await temp(t)
  const calls = []
  const a = await connections(root, async (url, opts) => {
    calls.push(JSON.parse(opts.body).messages[0].content)
    return Response.json({ choices: [{ message: { content: JSON.stringify({ message: 'OK' }) } }] })
  })
  const { id } = await a.manage({
    action: 'add',
    input: {
      type: 'deepseek',
      model: 'deepseek-flash',
      base: 'https://api.deepseek.com',
      label: 'DS',
      key: 'mock'
    }
  })
  const w = await workspace(root, undefined, {
    available: () => true,
    label: () => 'DS',
    ask: (_, prompt, image) => a.ask(id, prompt, image)
  })
  const data = Buffer.from([255, 216, 255, 217]).toString('base64')
  await change(w, 'import', { file: { photo: true, name: 'Ref.jpg', data } })
  await change(w, 'mode', { mode: 'ai:' + id })
  for (const sharePhoto of [false, true, false])
    await send(w, 'What should we measure?', { intent: 'chat', sharePhoto })
  assert.equal(typeof calls[0], 'string')
  assert.equal(calls[1][1].image_url.url, 'data:image/jpeg;base64,' + data)
  assert.ok(!calls[2].includes('base64'))
  const mark = { normal: [1, 0, 0], hit: [3, 0, 0], surfacePoints: [[3, 1, 1]], points: [[0, 0]] }
  await send(w, 'mark', { intent: 'chat', sharePhoto: true, strokes: [mark] })
  assert.equal(calls[3][1].image_url.url, png)
  assert.deepEqual(JSON.parse(calls[3][0].text.split('\n').at(-1)).marks[0].normal, mark.normal)
  const privateId = (await w.inspect(0)).data.history.find((m) => m.message === 'mark').sketch_id
  assert.ok(privateId)
  await change(w, 'mode', { mode: 'mcp' })
  const direct = await w.inspect(0, privateId)
  assert.equal(direct.image, null)
  assert.equal(direct.reference, undefined)
  assert.equal(direct.data.photoAttached, false)
  await send(w, 'Can you see?', { intent: 'chat' })
  const local = await w.inspect(0)
  assert.equal(local.image, null)
  await change(w, 'cancel')
  await send(w, 'This photo', { intent: 'chat', sharePhoto: true })
  assert.equal((await w.inspect(0)).image.toString(), 'ABC')
  assert.equal((await w.inspect(0, local.data.sketch_id)).image, null)
})
