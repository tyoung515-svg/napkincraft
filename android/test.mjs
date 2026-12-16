import assert from 'node:assert/strict'
import factory from 'replicad-opencascadejs'
import { setOC } from 'replicad'
import { model } from './geometry.js'
import { example, clampingSquare } from '../src/design.js'
import { plan } from '../src/local.js'
setOC(await factory({ print: () => {} }))
const tray = model(example)
const plate = plan(null, { text: '80 x 60 x 10 mm plate' }).design
const cut = model(plan(plate, { text: 'center hole 12 mm' }).design)
assert.ok(Math.abs(cut.body.volume_mm3 - (48000 - Math.PI * 36 * 10)) < 0.01)
const top = cut.topology()[0]
assert.ok(top.faces.every((f) => f.index >= 0 && f.triangles.length))
assert.ok(
  top.edges.some(
    ({ index }) => Math.abs(cut.measure([{ type: 'edge', index }]).items[0].diameter - 12) < 0.001
  )
)
assert.equal(
  cut.measure(
    [
      [0, 0, 0],
      [3, 4, 0]
    ].map((point) => ({ type: 'vertex', point }))
  ).distance_mm,
  5
)
for (const part of [
  tray,
  model(clampingSquare),
  cut,
  model({ ...example, features: [{ shape: 'disc', op: 'cup', width: 32, x: -40, y: 10, height: 20 }] })
]) {
  console.log(part.body)
  assert.ok(part.stl().size > 300)
  assert.ok((await part.step().text()).includes('ISO-10303-21'))
}

import { phonePlan } from './plan.js'
const withCup = phonePlan(example, {
  text: 'add a 24 mm cup',
  strokes: [
    {
      tool: 'circle',
      points: [
        [-32, 10],
        [-28, 16]
      ],
      hit: [-30, 13, 5]
    }
  ]
}).design
assert.equal(withCup.features[0].op, 'cup')
assert.equal(withCup.features[0].width, 24)
assert.ok(model(withCup).body.volume_mm3 > tray.body.volume_mm3)
assert.throws(() => phonePlan(example, { text: 'add cups', strokes: [] }))
assert.throws(() =>
  model({ ...plate, features: [{ shape: 'disc', op: 'cut', width: 10, height: 5, x: 100, y: 0 }] })
)
console.log('Solid geometry, through holes, raised cups, measurement, STEP and STL passed')

import { fromFile } from './geometry.js'
import { unpack } from './imports.js'
import { context } from './agent.js'
for (const format of ['step', 'stl']) {
  const source = { format, blob: cut[format]() }
  const first = await fromFile({ source })
  assert.ok(Math.abs(first.part.body.volume_mm3 - cut.body.volume_mm3) < 1.5)
  assert.equal(first.design.width, 80)
  const design = {
    ...first.design,
    features: [{ op: 'cut', shape: 'disc', x: 22, y: 0, width: 6, height: 10 }]
  }
  const second = await fromFile({ source, design })
  assert.ok(Math.abs(first.part.body.volume_mm3 - second.part.body.volume_mm3 - Math.PI * 90) < 0.05)
  assert.ok(second.part.stl().size > 300)
  assert.ok(second.part.step().size > 300)
  await assert.rejects(fromFile({ source, design: { ...design, height: 20 } }), /fixed/)
}
const encode = (s) => Buffer.from(s).toString('base64')
const colors = [{ body: 'Part', color: '#ff5500' }]
const parsed = unpack({ name: 'Part.JSON', data: encode(JSON.stringify({ design: plate, colors })) })
assert.equal(JSON.stringify(parsed.colors), JSON.stringify(colors))
assert.deepEqual(parsed.design, plate)
assert.throws(() => unpack({ name: 'bad.json', data: encode('invalid') }))
assert.throws(() => unpack({ name: 'bad.json', data: encode('{"shape":"nope"}') }))
for (const format of ['step', 'stl'])
  await assert.rejects(fromFile({ source: { format, blob: new Blob(['invalid']) } }), /closed solid/)
const direct = context({ source: 'private-source', messages: [], photo: 'private-photo' }, plate, {
  photo: true,
  image: 'private-image',
  strokes: []
})
assert.ok(!JSON.stringify(direct).includes('private-'))
console.log('STEP and STL edits, fixed bounds, JSON colors, invalid files and prompt privacy passed')

import { sampleMug } from './plan.js'
import { validate } from './design.js'
import { cleanReply, instructions } from './agent.js'
import { makeExchange, parseReply } from './exchange.js'
import * as THREE from 'three'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
const close = (a, b, tol = 0.001) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
const block = { shape: 'box', width: 60, depth: 50, height: 40, features: [] }
const withOps = (...ops) => model({ ...block, ops })
const sideCut = { op: 'subtract', shape: 'disc', width: 8, axis: 'X', at: [0, 0, 20], through: true }
close(withOps(sideCut).body.volume_mm3, 120000 - 60 * 16 * Math.PI)
close(withOps({ ...sideCut, axis: [1, 0.5, 0] }).body.volume_mm3, 120000 - Math.hypot(60, 30) * 16 * Math.PI)
close(
  withOps({ ...sideCut, axis: '-Y', at: [0, 25, 20], through: false, height: 20 }).body.volume_mm3,
  120000 - 20 * 16 * Math.PI
)
close(
  withOps({ ...sideCut, axis: 'Z', at: [-15, 0, 0], repeat: { count: 3, step: [15, 0, 0] } }).body.volume_mm3,
  120000 - 3 * 40 * 16 * Math.PI
)
close(
  withOps({ ...sideCut, axis: 'Z', at: [15, 0, 0], repeat: { count: 4, angle: 90 } }).body.volume_mm3,
  120000 - 4 * 40 * 16 * Math.PI
)
close(withOps({ op: 'shell', size: 3, target: 'top' }).body.volume_mm3, 120000 - 54 * 44 * 37)
for (const op of ['fillet', 'chamfer'])
  assert.ok(withOps({ op, size: 2, target: 'vertical' }).body.volume_mm3 < 120000)
close(
  withOps({
    op: 'union',
    shape: 'box',
    width: 8,
    depth: 10,
    axis: 'Y',
    at: [0, 24, 20],
    height: 11,
    roll: 45
  }).body.volume_mm3,
  120000 + 800
)
close(
  withOps({ op: 'intersect', shape: 'sphere', width: 20, at: [0, 0, 20] }).body.volume_mm3,
  (4000 * Math.PI) / 3
)
close(
  withOps({ op: 'subtract', shape: 'ellipse', width: 6, depth: 10, through: true }).body.volume_mm3,
  120000 - 40 * 15 * Math.PI
)
close(
  withOps({
    op: 'subtract',
    shape: 'profile',
    points: [
      [0, 0],
      [5, 0],
      [0, 5]
    ],
    through: true
  }).body.volume_mm3,
  119500
)
assert.ok(
  withOps({
    op: 'union',
    shape: 'sweep',
    path: [
      [0, 0],
      [10, 0],
      [20, 10, 10, 20]
    ],
    diameter: 6,
    at: [0, 0, 39]
  }).body.volume_mm3 > 120000
)
const revolve = {
  shape: 'revolve',
  profile: [
    [0, 0],
    [42, 0],
    [42, 90],
    [38, 90],
    [38, 6],
    [0, 6]
  ]
}
close(model(revolve).body.volume_mm3, Math.PI * (42 * 42 * 90 - 38 * 38 * 84))
close(model({ shape: 'sphere', width: 20 }).body.volume_mm3, (4000 * Math.PI) / 3)
close(
  model({
    shape: 'loft',
    sections: [
      { shape: 'disc', width: 40, z: 0 },
      { shape: 'disc', width: 20, z: 50 }
    ]
  }).body.volume_mm3,
  (Math.PI * 50 * 700) / 3
)
const localCut = phonePlan(block, {
  text: '8 mm hole',
  strokes: [{ tool: 'circle', hit: [30, 0, 20], normal: [1, 0, 0] }]
})
close(model(localCut.design).body.volume_mm3, withOps(sideCut).body.volume_mm3)
const edit = { ...block, ops: [sideCut] }
assert.deepEqual(phonePlan(edit, { text: 'make it 50 mm tall' }).design.ops, validate(edit).ops)
assert.deepEqual(
  unpack({ name: 'edited.json', data: encode(JSON.stringify({ design: edit })) }).design,
  validate(edit)
)
const fileEdit = await fromFile({ source: { format: 'step', blob: model(block).step() }, design: edit })
close(fileEdit.part.body.volume_mm3, withOps(sideCut).body.volume_mm3)
assert.throws(() => withOps({ ...sideCut, axis: [0, 0, 0] }), /direction/)
assert.throws(() => withOps({ ...sideCut, repeat: { count: 1000, angle: 30 } }), /count/)
assert.throws(() => withOps({ ...sideCut, at: [0, 200, 20] }), /Operation 1/)
assert.throws(() => withOps({ op: 'union', shape: 'sphere', width: 10, at: [100, 100, 100] }), /connected/)
assert.throws(() => withOps({ op: 'handle', z: 20, side: 'left', span: 90, reach: 30, diameter: 6 }), /wall/)
assert.throws(() => withOps({ op: 'script' }), /Unknown/)
const mug = model(sampleMug)
close(mug.body.bbox.min[0], -76)
close(mug.body.bbox.max[0], 42)
close(mug.body.bbox.max[2], 90)
const stl = new STLLoader().parse(await mug.stl().arrayBuffer())
const mesh = new THREE.Mesh(stl, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
const rayHits = (x, z) =>
  new Set(
    new THREE.Raycaster(new THREE.Vector3(x, -100, z), new THREE.Vector3(0, 1, 0))
      .intersectObject(mesh)
      .map((p) => p.distance.toFixed(4))
  ).size
assert.equal(rayHits(-52, 45), 0, 'finger opening must be clear')
assert.ok(rayHits(-71, 45) >= 2, 'outer grip')
for (const z of [20, 70]) assert.ok(rayHits(-44, z) >= 2, 'joined handle mounts')
assert.equal(rayHits(0, 45), 4, 'two walls, hollow interior')
close(
  (await fromFile({ source: { format: 'step', blob: mug.step() } })).part.body.volume_mm3,
  mug.body.volume_mm3,
  0.1
)
const moved = phonePlan(sampleMug, { text: 'move handle to right' }).design
close(model(moved).body.bbox.max[0], 76)
for (const side of ['front', 'back'])
  close(
    model(phonePlan(sampleMug, { text: 'move handle to ' + side }).design).body.volume_mm3,
    mug.body.volume_mm3,
    1
  )
const response = { message: 'Upright loop', design: sampleMug }
assert.deepEqual(cleanReply(response, false).design, sampleMug)
assert.equal(cleanReply(response, true).design, null)
for (const id of ['claude', 'gemini']) {
  const exchange = makeExchange(
    { messages: [] },
    sampleMug,
    { text: 'Change the handle', strokes: [] },
    'ai:' + id
  )
  assert.ok(exchange.prompt.includes(instructions))
  assert.deepEqual(
    parseReply(exchange, JSON.stringify({ ...response, requestId: exchange.code })).design,
    sampleMug
  )
}
console.log(
  'Side and angled bores, booleans, patterns, finishing, sweep, loft, revolve, agent and import paths, mug handle opening, mounts and STEP passed'
)
