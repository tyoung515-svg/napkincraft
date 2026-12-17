import { randomUUID } from 'node:crypto'
import { jigCommands } from './jig.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile, rm, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { nativeSteps } from './native.js'
import { validate } from './src/portable.js'
import { pockets, round } from './src/design.js'
const execute = promisify(execFile)

export function compile(input) {
  const d = validate(input)
  const { width: w, depth: b, height: h, radius: r, wall: m } = d
  const ops = d.ops
  if (d.shape === 'square') return { ...jigCommands(d), ops }
  if (['sphere', 'loft', 'revolve'].includes(d.shape))
    return {
      commands: nativeSteps({ ...d, op: 'new', at: [0, 0, d.shape === 'sphere' ? d.width / 2 : 0] }, 0),
      ops
    }
  const commands = []
  const add = (command, params = {}) => commands.push({ command, params })
  const fillet = (edges, radius) => add('solid.fillet', { edges, radius })
  function corners(x, y, width, depth, z, radius) {
    if (radius > 0)
      fillet(
        [-1, 1].flatMap((i) => [-1, 1].map((j) => [x + (i * width) / 2, y + (j * depth) / 2, z])),
        radius
      )
  }
  function profile(s, x, y, offset, distance, operation) {
    add('sketch.create', { plane: 'XY', offset })
    add('sketch.line', {
      points: s.outline.map(([u, v]) => [round(x + u * s.width), round(y + v * s.depth)]),
      closed: true
    })
    add('sketch.finish')
    add('solid.extrude', { distance, operation })
  }
  add('parameters.add', { name: 'PartHeight', expression: h + ' mm' })
  if (d.shape === 'disc') {
    add('solid.cylinder', { diameter: w, height: 'PartHeight', operation: 'new' })
  } else if (d.shape === 'profile') {
    profile(d, 0, 0, 0, 'PartHeight', 'new')
  } else {
    add('solid.box', { length: w, width: b, height: 'PartHeight', corner: [-w / 2, -b / 2, 0] })
    corners(0, 0, w, b, h / 2, r)
    if (d.shape === 'tray') {
      const rims = []
      for (const [x, y, a, c] of pockets(d)) {
        add('solid.box', {
          length: a,
          width: c,
          height: 'PartHeight',
          corner: [x - a / 2, y - c / 2, m],
          operation: 'cut'
        })
        corners(x, y, a, c, (m + h) / 2, Math.min(r * 0.68, a * 0.4, c * 0.4))
        rims.push([x, y - c / 2, h])
      }
      if (r > 1) {
        fillet([[0, -b / 2, 0]], Math.min(m * 0.65, r * 0.6))
        fillet([[0, -b / 2, h], ...rims], Math.min(m * 0.24, r * 0.2, (h - m) * 0.25))
      }
    }
  }
  for (const f of d.features) {
    const { x, y, op: operation, width, depth } = f
    if (operation === 'cup' || operation === 'pocket') {
      // Width is the clear inside diameter. Keep the original floor intact for raised cups.
      const floor = d.shape === 'tray' ? m : h
      if (operation === 'cup') {
        add('solid.cylinder', {
          base: [x, y, floor - 0.1],
          diameter: width + 2 * f.wall,
          height: f.height + 0.1,
          operation: 'join'
        })
      }
      const bottom = operation === 'cup' ? floor : round(floor - f.height)
      add('solid.cylinder', {
        base: [x, y, bottom],
        diameter: width,
        height: f.height + 0.2,
        operation: 'cut'
      })
      continue
    }
    const cutting = operation === 'cut'
    const z = cutting ? -1 : d.shape === 'tray' ? m - 0.1 : 'PartHeight - 0.1 mm'
    const height = cutting ? 'PartHeight + 2002 mm' : f.height + 0.1
    if (f.shape === 'disc') add('solid.cylinder', { base: [x, y, z], diameter: width, height, operation })
    if (f.shape === 'box')
      add('solid.box', {
        corner: [x - width / 2, y - depth / 2, z],
        length: width,
        width: depth,
        height,
        operation
      })
    if (f.shape === 'profile') profile(f, x, y, z, height, operation)
  }
  return { commands, ops }
}
// Agents supply geometry only. Never run file, shell, plugin, network or batch commands.
const allowed = new Set(
  `parameters.add sketch.create sketch.finish sketch.line sketch.circle sketch.arc sketch.circle.center sketch.arc.three_point sketch.rectangle.rounded
sketch.rectangle.center sketch.rectangle.two_point sketch.ellipse sketch.spline sketch.point
solid.box solid.cylinder solid.cone solid.sphere solid.torus solid.extrude solid.revolve
solid.fillet solid.chamfer solid.shell solid.hole solid.combine solid.loft solid.sweep
solid.mirror solid.pattern.rectangular solid.pattern.circular`.split(/\s+/)
)
export function checkScript(commands) {
  if (
    !Array.isArray(commands) ||
    !commands.length ||
    commands.length > 150 ||
    JSON.stringify(commands).length > 100000
  )
    throw Error('Provide 1–150 SolidCraft modeling commands under 100 KB.')
  return {
    commands: commands.map(({ command, params = {} }) => {
      if (!allowed.has(command))
        throw Error('Unsupported command ' + command + '. Allowed: ' + [...allowed].join(', '))
      return { command, params }
    })
  }
}
async function run(dir, args, timeout = 30000) {
  try {
    return (
      await execute(process.env.NAPKIN_SOLIDCRAFT || 'solidcraft-cli', args, {
        windowsHide: true,
        cwd: dir,
        timeout,
        maxBuffer: 2 ** 20
      })
    ).stdout
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Install solidcraft-cli and put it on PATH.')
    if (e.killed && e.signal === 'SIGTERM') throw Error('SolidCraft timed out after ' + timeout / 1000 + ' seconds.')
    throw Error(e.stderr?.trim().slice(-700) || 'SolidCraft could not finish this build.')
  }
}
// Inputs are staged by the workspace under fixed names. File commands never
// enter the agent command allowlist or the replay script.
export async function importSolid(dir, bytes, format) {
  if (format === 'stl') {
    await writeFile(join(dir, 'part.stl'), bytes)
    await writeFile(
      join(dir, 'convert.json'),
      JSON.stringify({
        commands: [
          { command: 'file.stl_to_step', params: { input: 'part.stl', output: 'source.step', units: 'mm' } }
        ]
      })
    )
    await run(dir, ['run', 'convert.json', '--param-check', 'strict', '--quiet'])
  } else {
    if (!bytes.subarray(0, 128).toString().includes('ISO-10303-21')) throw Error('Choose a STEP file.')
    await writeFile(join(dir, 'source.step'), bytes)
  }
}
export async function build(dir, script, source = false, { starter = false } = {}) {
  let commands = [...script.commands]
  async function stage() {
    const args = ['run']
    if (commands.length) {
      await writeFile(join(dir, 'design.json'), JSON.stringify(checkScript(commands)))
      args.push('design.json')
    } else if (source) await writeFile(join(dir, 'design.json'), '{"commands":[]}')
    else throw Error('Missing model commands.')
    if (source) args.push('--in', 'source.step')
    const info = JSON.parse(
      await run(
        dir,
        [...args, '--param-check', 'strict', '--save', 'model.sc', '--out', 'model.stl'],
        // A cold first launch on Intel Macs can take over 30 seconds to build the sample tray.
        starter ? 90000 : undefined
      )
    )
    if (!info.body_count || info.bodies.some((b) => !b.closed))
      throw Error('The model must contain closed solids.')
    return info.bodies.map(({ name, bbox, faces, volume_mm3 }) => ({ name, bbox, faces, volume_mm3 }))
  }
  let bodies = await stage()
  for (const [i, s] of (script.ops || []).entries()) {
    try {
      if (bodies.length !== 1) throw Error('Choose a single solid for portable operations.')
      const before = bodies[0]
      const mesh = ['fillet', 'chamfer', 'shell'].includes(s.op) ? (await topology(dir))[0] : undefined
      const steps = nativeSteps(s, i + 1, before.bbox, mesh)
      // Some STEP files put the only solid inside a nested component.
      if (source)
        for (const step of steps) {
          if (step.params.operation) step.params.targets = [before.name]
        }
      commands.push(...steps)
      bodies = await stage()
      if (bodies.length !== 1) throw Error('Keep one connected solid.')
      if (Math.abs(bodies[0].volume_mm3 - before.volume_mm3) < 1e-6)
        throw Error('The tool missed the part or did not change it.')
    } catch (e) {
      throw Error('Operation ' + (i + 1) + ' (' + s.op + '). ' + e.message)
    }
  }
  script.commands = commands
  delete script.ops
  return bodies
}
export async function exportFile(dir, format) {
  if (!['sc', 'stl', 'step', '3mf', 'json'].includes(format)) throw Error('Unknown export type.')
  const file = format === 'json' ? 'design.json' : 'model.' + format
  if (['step', '3mf'].includes(format)) await run(dir, ['run', '--in', 'model.sc', '--out', file])
  return readFile(join(dir, file))
}
export async function snapshot(dir, view) {
  if (!['iso', 'top', 'front', 'right', 'back', 'left', 'bottom'].includes(view)) throw Error('Unknown view.')
  const file = view + '.png'
  await run(dir, [
    'snapshot',
    'model.sc',
    '--out',
    file,
    '--width',
    '800',
    '--height',
    '600',
    '--view',
    view,
    '--no-grid',
    '--no-axes'
  ])
  return readFile(join(dir, file))
}

export const modelingCommands = [...allowed]
export function revisedCommands(base, { changes = [], append = [] }) {
  if (!Array.isArray(changes) || !Array.isArray(append) || !(changes.length + append.length))
    throw Error('Supply changes or append steps.')
  const steps = structuredClone(base)
  for (const { step, params } of changes) {
    if (
      !Number.isInteger(step) ||
      step < 1 ||
      step > steps.length ||
      !params ||
      typeof params !== 'object' ||
      Array.isArray(params)
    )
      throw Error('Use an existing one-based step number with a params object.')
    steps[step - 1].params = { ...steps[step - 1].params, ...params }
  }
  return checkScript([...steps, ...append]).commands
}

// Read the native topology so a click selects a design face or edge, never an STL seam.
export async function topology(dir) {
  const file = 'selection-' + randomUUID() + '.json'
  try {
    await run(dir, ['export-snapshot', 'model.sc', '--out', file])
    const { bodies } = JSON.parse(await readFile(join(dir, file), 'utf8'))
    return bodies.map(({ name, positions, faces, edges, vertices }) => ({
      name,
      positions,
      faces: faces.map(({ index, name, triangles }) => ({ index, name, triangles })),
      edges: edges.map(({ index, path }) => ({ index, path })),
      vertices: vertices.map(({ point }) => point)
    }))
  } finally {
    await rm(join(dir, file), { force: true })
  }
}

// Reconstruct fixed read-only commands. No user-supplied command names or paths.
export async function measure(dir, bodies, groups) {
  if (!Array.isArray(groups) || !groups.length || groups.length > 2) throw Error('Select one or two pairs.')
  const commands = groups.map((group) => {
    if (!Array.isArray(group) || group.length < 1 || group.length > 2) throw Error('Pick one or two items.')
    const items = group.map(({ type, body, index, point }) => {
      const found = bodies.find((b) => b.name === body)
      if (!found) throw Error('This part is no longer available.')
      if (
        type === 'vertex' &&
        Array.isArray(point) &&
        point.length === 3 &&
        point.every(
          (x, k) => Number.isFinite(x) && x >= found.bbox.min[k] - 0.01 && x <= found.bbox.max[k] + 0.01
        )
      )
        return { type, body, point }
      if (['face', 'edge'].includes(type) && Number.isSafeInteger(index) && index >= 0 && index < 10000000)
        return { type, body, index }
      throw Error('Choose a point, edge or face on the model.')
    })
    return { command: 'inspect.measure', params: { items } }
  })
  const file = 'measure-' + randomUUID() + '.json'
  try {
    await writeFile(join(dir, file), JSON.stringify({ commands }))
    const results = JSON.parse(await run(dir, ['run', file, '--in', 'model.sc', '--results']))
    if (
      !Array.isArray(results) ||
      results.length !== groups.length ||
      results.some((r, i) => groups[i].length === 2 && !Number.isFinite(r.distance_mm))
    )
      throw Error('Try another selection.')
    return results
  } finally {
    await rm(join(dir, file), { force: true })
  }
}

// Appearance commands are constructed here, independently from editable geometry steps.
export async function paintModel(dir, script, colors) {
  const commands = colors.map(({ body, face, color }) => ({
    command: 'appearance.assign',
    params: face ? { body, faces: [face], color } : { bodies: [body], color }
  }))
  await writeFile(join(dir, 'appearance.json'), JSON.stringify({ commands }))
  await run(dir, [
    'run',
    'appearance.json',
    '--in',
    'model.sc',
    '--param-check',
    'strict',
    '--save',
    'painted.sc'
  ])
  await rename(join(dir, 'painted.sc'), join(dir, 'model.sc'))
  await writeFile(join(dir, 'design.json'), JSON.stringify({ commands: [...script.commands, ...commands] }))
}
