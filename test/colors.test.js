import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { workspace } from '../workspace.js'

test('Colors from chat and MCP follow their parts through a resize, export and restore', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'napkin-paint-'))
  t.after(() => rm(dir, { force: true, recursive: true }))
  const gold = { body: 'XPad', color: '#faca01' }
  const w = await workspace(dir, undefined, {
    available: () => true,
    label: () => 'Mock',
    ask: async () => JSON.stringify({ message: 'Recolored the pad.', colors: [gold] })
  })
  const u = (action, args = {}) => w.update({ token: w.token(), action, ...args })
  const send = (text, intent = 'auto') =>
    u('send', { request: { intent, text, image: 'data:image/png;base64,QUJD', strokes: [] } })
  await u('square')
  const plain = await u('clamp')
  await u('mode', { mode: 'ai:mock' })
  assert.equal((await send('Try gold?', 'chat')).current, plain.current)
  const first = await send('Paint the first pad gold')
  assert.equal(first.versions.at(-1).colors[0].color, gold.color)
  assert.equal(first.versions.at(-1).kit.board, 18)
  const script = JSON.parse(await w.file(first.current, 'json'))
  assert.equal(script.commands.at(-1).command, 'appearance.assign')
  assert.equal((await w.inspect(0)).data.commands.length, script.commands.length - 1)
  assert.ok((await w.file(first.current, '3mf')).length > 1000)
  await u('mode', { mode: 'mcp' })
  const { pending: key } = await send('Make the other one green, change the board to 20 mm')
  const reply = (colors) =>
    u('reply', { key, message: 'Updated', colors, changes: [{ step: 21, params: { expression: '20 mm' } }] })
  await assert.rejects(reply([{ body: 'YPad', color: 'bad' }]))
  const state = await reply([{ body: 'YPad', color: '#227733' }])
  assert.equal(state.versions.at(-1).kit.board, 20)
  assert.deepEqual(
    state.versions.at(-1).colors.map((c) => c.color),
    [gold.color, '#227733']
  )
  await u('restore', { key: plain.current })
  assert.deepEqual((await w.inspect(0)).data.colors, [])
})
