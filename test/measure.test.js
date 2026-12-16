import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { workspace } from '../workspace.js'
import { selectable, boardGaps } from '../src/picking.js'

test('Measure the saved native parts without editing a revision or accepting arbitrary CAD instructions', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'napkin-measure-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const ws = await workspace(root)
  const update = (action, args = {}) => ws.update({ token: ws.token(), action, ...args })
  await update('square')
  const a = await update('clamp')
  const b = await update('send', {
    request: { intent: 'build', text: '20 mm', image: 'data:image/png;base64,QUJD', strokes: [] }
  })
  for (const [key, width] of [
    [a.current, 18],
    [b.current, 20]
  ]) {
    const model = selectable(await ws.topology(key))
    const pairs = boardGaps(model.faces)
    const measured = await ws.measure(key, pairs)
    assert.deepEqual(
      measured.map((r) => r.distance_mm),
      [width, width]
    )
    model.dispose()
  }
  const key = b.current
  const edge = (index) => ({ type: 'edge', body: 'XPad', index })
  const vertex = (point) => ({ type: 'vertex', body: 'XPad', point })
  const [pad, bore] = await ws.measure(key, [
    [edge(0), edge(2)],
    [edge(9), edge(13)]
  ])
  assert.equal(pad.distance_mm, 9)
  assert.equal(bore.items[0].diameter, 10)
  assert.ok(Math.abs(bore.distance_mm - 3) < 1e-6)
  const [d, g] = await ws.measure(key, [
    [vertex([-89, 5, 31.75]), edge(2)],
    [vertex([-80, 0, 20]), { body: 'CornerClamp', type: 'face', index: 49 }]
  ])
  assert.equal(d.distance_mm, 9)
  assert.equal(g.distance_mm, 20)
  await assert.rejects(ws.measure(key, [[{ ...edge(1), type: 'file.export' }]]))
  await assert.rejects(ws.measure(key, [[{ ...edge(1), body: 'other' }]]))
  await assert.rejects(ws.measure(key, [[vertex([1000, 1000, 1000])]]))
  await assert.rejects(ws.measure(key, [[edge(-1)]]))
  assert.deepEqual(ws.view(), b)
})
