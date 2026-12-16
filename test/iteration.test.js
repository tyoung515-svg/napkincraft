import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { workspace } from '../workspace.js'
import { clampCommands } from '../jig.js'
import { clampingSquare } from '../src/design.js'

async function project(t) {
  const root = await mkdtemp(join(tmpdir(), 'napkin-iterate-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const prompts = [],
    replies = []
  const ws = await workspace(root, undefined, {
    available: () => true,
    label: () => 'Example',
    ask: async (mode, prompt) => {
      prompts.push(JSON.parse(prompt.split('\n').at(-1)))
      assert.ok(replies.length)
      return JSON.stringify(replies.shift())
    }
  })
  const update = (action, args = {}) => ws.update({ action, token: ws.token(), ...args })
  const send = (text, intent = 'auto', strokes = []) =>
    update('send', { request: { text, intent, strokes, image: 'data:image/png;base64,QUJD' } })
  await update('square')
  await update('mode', { mode: 'ai:test' })
  return { ws, send, update, prompts, replies }
}
test('Clarification keeps marks, answer adds a separate part, follow-up changes only that part', async (t) => {
  const { ws, send, prompts, replies } = await project(t)
  const v1 = ws.view().versions[0]
  const jaw = {
    command: 'solid.box',
    params: {
      corner: [-99, -25, 0],
      length: 10,
      width: 30,
      height: 24,
      body_name: 'OuterJaw',
      operation: 'new'
    }
  }
  replies.push(
    { message: 'How thick is the wood?', choices: ['18 mm', '25 mm'] },
    { message: 'I added an outer jaw.', append: [jaw], show_view: 'top' },
    { message: 'Widened.', changes: [{ step: 10, params: { width: 35 } }] },
    { message: 'Unwanted change', changes: [{ step: 10, params: { width: 50 } }] }
  )
  const chat = await send('Make a separate jaw here', 'auto', [
    {
      tool: 'circle',
      hit: [-94, -10, 0],
      points: [
        [-99, -25],
        [-89, 5]
      ]
    }
  ])
  assert.equal(chat.current, v1.id)
  assert.deepEqual(chat.messages.at(-1).choices, ['18 mm', '25 mm'])
  const v2 = (await send('18 mm')).versions.at(-1)
  assert.equal(v2.bodies.length, 2)
  assert.equal(v2.show_view, 'top')
  assert.deepEqual(prompts[1].history.at(-2).marks[0].hit, [-94, -10, 0])
  const v3 = (await send('Make it 5 mm wider')).versions.at(-1)
  assert.deepEqual(prompts[2].commands.at(-1), { step: 10, ...jaw })
  assert.equal(v3.parent, v2.id)
  assert.deepEqual(v3.bodies[0], v1.bodies[0])
  assert.equal(v3.bodies[1].volume_mm3, 8400)
  assert.equal((await send('Could it be larger?', 'chat')).current, v3.id)
})
test('Bad proposal is repaired once. Repeated rejection leaves version and request intact', async (t) => {
  const { ws, send, prompts, replies } = await project(t)
  const invalid = { message: 'Tried', append: [{ command: 'file.export' }] }
  replies.push(invalid, { message: 'Height adjusted.', edit: { height: 22 } }, invalid, invalid)
  const v2 = (await send('Change the height')).versions.at(-1)
  assert.equal(v2.design.height, 22)
  assert.match(prompts[1].repair.error, /Unsupported/)
  const state = await send('Do something else')
  assert.equal(state.current, v2.id)
  assert.match(state.messages.at(-1).message, /kept/)
  assert.equal(state.messages.at(-2).message, 'Do something else')
  assert.equal(prompts.length, 4)
  assert.equal(ws.view().versions.length, 2)
})
test('Clamping kit has two independently moving pads. MCP can revise the same steps and restore V1', async (t) => {
  const { ws, send, update, replies } = await project(t)
  const original = ws.view().current
  replies.push({ message: 'Here is a clamp', clamp: { board: 18 } })
  const clamp = (await send('Use bolts and 18 mm wood')).versions.at(-1)
  assert.equal(clamp.kit.board, 18)
  assert.deepEqual(
    clamp.bodies.map((b) => b.name),
    ['CornerClamp', 'XPad', 'YPad']
  )
  await update('mode', { mode: 'mcp' })
  const { pending: key } = await send('Change to 25 mm')
  const { data } = await ws.inspect(0)
  const index = data.commands.findIndex((c) => c.params.name === 'BoardThickness')
  const reply = (changes) => update('reply', { key, message: 'Adjusted', changes })
  await assert.rejects(reply([{ step: 0, params: {} }]))
  await assert.rejects(reply([{ step: index + 1, params: { expression: '18 mm' } }]), /unchanged/)
  const changed = (await reply([{ step: index + 1, params: { expression: '25 mm' } }])).versions.at(-1)
  assert.equal(changed.kit.board, 25)
  assert.deepEqual(changed.bodies[0], clamp.bodies[0])
  assert.equal(changed.bodies[1].bbox.max[0], -85)
  assert.equal(changed.bodies[2].bbox.max[1], -85)
  await update('restore', { key: original })
  assert.equal((await ws.inspect(0)).data.commands.length, 9)
  assert.throws(() => clampCommands(clampingSquare, 28))
})
