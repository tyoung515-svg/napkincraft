import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { workspace } from '../workspace.js'
import { plan } from '../src/local.js'
import { validate, example } from '../src/design.js'
import { compile, checkScript, build } from '../cad.js'

async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'napkin-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
test('Local requests update a copy and clarify unsupported changes', () => {
  assert.equal(plan(example, { text: 'Make it taller' }).design.height, 35)
  assert.equal(plan(example, { text: 'four compartments' }).design.layout, 'four')
  assert.equal(plan(example, { text: '40 mm tall' }).design.height, 40)
  assert.equal(example.height, 28)
  assert.throws(() => plan(example, { text: 'Redesign it' }), /switch to MCP/)
  assert.throws(() => validate({ ...example, width: NaN }))
})
test('Freehand triangle becomes an editable extrusion', async (t) => {
  const { design } = plan(null, {
    text: '100 x 60 x 10',
    strokes: [
      {
        tool: 'pen',
        points: [
          [0, 0],
          [50, 0],
          [100, 0],
          [50, 60],
          [0, 0]
        ]
      }
    ]
  })
  assert.equal(design.shape, 'profile')
  const [body] = await build(await folder(t), compile(design))
  assert.equal(body.volume_mm3, 30000)
  assert.deepEqual(body.bbox.max, [50, 30, 10])
})
test('Arbitrary file, nested and unknown commands are denied', () => {
  for (const command of ['file.export', 'batch', 'plugins.run', 'file.open', '__proto__'])
    assert.throws(() => checkScript([{ command }]), /Unsupported/)
})
test('Conversation, failed build, independent agent, and revisions survive restart', async (t) => {
  const root = await folder(t)
  const ws = await workspace(root)
  const update = (args) => ws.update({ token: ws.token(), ...args })
  await update({ action: 'mode', mode: 'mcp' })
  await update({ action: 'new', name: 'Test part' })
  const send = (text) =>
    update({
      action: 'send',
      request: { intent: 'build', text, image: 'data:image/png;base64,QUJD', strokes: [] }
    })
  const first = await send('Make a brick')
  await update({ action: 'reply', key: first.pending, message: 'How long?', show_view: 'front' })
  const next = await send('30 mm')
  const request = await ws.inspect(0, first.pending)
  assert.equal(request.data.request_id, next.pending)
  assert.equal(request.data.sketch_id, first.pending)
  assert.equal(request.image.toString(), 'ABC')
  const answer = { action: 'reply', key: next.pending, message: 'Here is the brick.', show_view: 'top' }
  await assert.rejects(update({ ...answer, commands: [{ command: 'solid.box', params: { height: -1 } }] }))
  assert.equal(ws.view().pending, next.pending)
  const done = await update({
    ...answer,
    commands: [{ command: 'solid.box', params: { length: 30, width: 20, height: 10 } }]
  })
  assert.equal(done.versions[0].bodies[0].volume_mm3, 6000)
  const again = await workspace(root)
  assert.equal(again.view().current, done.current)
  assert.equal((await again.inspect(0)).data.commands[0].command, 'solid.box')
  assert.equal(again.view().pending, null)
})
test('Chat protects markup, measured dimensions override rough marks, and retry branches from the source', async (t) => {
  const root = await folder(t)
  const ws = await workspace(root)
  const update = (args) => ws.update({ token: ws.token(), ...args })
  const original = ws.view().current
  const strokes = [
    [-60, 23],
    [-8, 22],
    [-57, -28],
    [-12, -27]
  ].map(([x, y], i) => ({
    tool: 'circle',
    hit: [x, y, 5],
    points: [
      [x - 18 - i, y - 18],
      [x + 18 + i, y + 18]
    ]
  }))
  const request = {
    text: 'lets make 4 25mm holes spaced evenly in the side I drew on',
    strokes,
    image: 'data:image/png;base64,QUJD'
  }
  const chat = await update({ action: 'send', request: { ...request, intent: 'chat' } })
  assert.equal(chat.current, original)
  assert.equal(chat.messages.at(-1).intent, 'chat')
  assert.throws(() => plan(example, { text: 'What if it was taller?', strokes }))
  assert.throws(() => plan(example, { text: '3 holes', strokes }), /counted/)
  const edited = await update({ action: 'send', request: { ...request, intent: 'build' } })
  const [v1, v2] = edited.versions
  assert.equal(v2.design.features.length, 4)
  assert.deepEqual(
    v2.design.features.map((f) => [f.x, f.y, f.width]),
    [
      [-56.17, -21.17, 25],
      [-56.17, 21.17, 25],
      [-14.83, -21.17, 25],
      [-14.83, 21.17, 25]
    ]
  )
  assert.ok(Math.abs(v1.bodies[0].volume_mm3 - v2.bodies[0].volume_mm3 - 4 * Math.PI * 12.5 ** 2 * 5) < 0.01)
  const retry = await update({ action: 'retry', key: edited.messages.at(-2).key })
  assert.equal(retry.versions[2].parent, original)
  assert.equal(retry.versions[2].design.features.length, 4)
})

test('Conversational edits replace cuts with closed cups, leave their centers fixed and preserve the floor', async (t) => {
  const root = await folder(t)
  const original = {
    ...example,
    features: [-55, -15].flatMap((x) =>
      [-20, 20].map((y) => ({ op: 'cut', shape: 'disc', width: 25, depth: 25, height: 10, x, y }))
    )
  }
  const cups = {
    ...original,
    features: original.features.map((f) => ({ ...f, op: 'cup', height: 20, wall: 2 }))
  }
  const ws = await workspace(root, async (p, v, entry) => ({
    message: 'Cups',
    design: v.design.features.length ? cups : original
  }))
  const update = (args) => ws.update({ token: ws.token(), ...args })
  const send = (intent, text) =>
    update({ action: 'send', request: { text, intent, strokes: [], image: 'data:image/png;base64,QUJD' } })
  await update({ action: 'mode', mode: 'bob' })
  const plate = await send('auto', 'Add four holes')
  const chat = await send('chat', 'Would cups work here?')
  assert.equal(chat.current, plate.current)
  const made = await send('auto', 'I meant cups')
  assert.equal(made.versions.length, 3)
  const [v1, v2, v3] = made.versions
  assert.equal(v3.parent, v2.id)
  assert.deepEqual(
    v3.design.features.map((f) => [f.x, f.y]),
    original.features.map((f) => [f.x, f.y])
  )
  assert.ok(
    Math.abs(v3.bodies[0].volume_mm3 - v1.bodies[0].volume_mm3 - 4 * Math.PI * 20 * (14.5 ** 2 - 12.5 ** 2)) <
      0.001
  )
  assert.throws(
    () => validate({ ...original, features: [{ ...original.features[0], op: 'pocket', height: 6 }] }),
    /through the floor/
  )
})
