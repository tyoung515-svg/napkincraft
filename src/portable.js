// Data-only design contract used by both CAD engines.
import { round, validate as classic } from './design.js'

function check(condition, message) {
  if (!condition) throw Error(message)
}
function number(n, low = 0.2, high = 2000) {
  check(Number.isFinite(n) && n >= low && n <= high, 'Expected a number from ' + low + ' to ' + high + '.')
  return round(n)
}
const coord = (n) => number(n, -4000, 4000)
function vector(v, n = 3) {
  check(Array.isArray(v) && v.length === n, 'Expected ' + n + ' coordinates.')
  return v.map(coord)
}
function axis(a = 'Z') {
  if (['X', 'Y', 'Z', '-X', '-Y', '-Z'].includes(a)) return a
  const v = vector(a)
  check(Math.hypot(...v) > 0, 'Choose a nonzero direction.')
  return v
}
function points(p, min = 3, max = 64) {
  check(
    Array.isArray(p) && p.length >= min && p.length <= max,
    'Use ' + min + ' to ' + max + ' profile points.'
  )
  const out = p.map((v) => vector(v, 2))
  if (out[0].every((n, i) => n === out.at(-1)[i])) out.pop()
  check(out.length >= min, 'Use a closed profile with at least three distinct points.')
  return out
}
function section(s) {
  const shape = s?.shape
  check(
    ['disc', 'box', 'ellipse', 'profile'].includes(shape),
    'Choose disc, box, ellipse or profile for this section.'
  )
  if (shape === 'profile') return { shape, points: points(s.points) }
  const width = number(s.width)
  const depth = shape === 'disc' ? width : number(s.depth)
  const radius = shape === 'box' ? number(s.radius ?? 0, 0, Math.min(width, depth) / 2 - 0.01) : 0
  return { shape, width, depth, radius }
}

const advanced = ['sphere', 'revolve', 'loft']
function tool(s) {
  const shape = s.shape
  if (shape === 'sphere') return { shape, width: number(s.width) }
  if (shape === 'revolve') {
    const profile = points(s.profile)
    check(
      profile.every(([r]) => r >= 0),
      'Revolution radii must be nonnegative.'
    )
    return { shape, profile, angle: number(s.angle ?? 360, 1, 360) }
  }
  if (shape === 'loft') {
    check(
      Array.isArray(s.sections) && s.sections.length >= 2 && s.sections.length <= 8,
      'Use two to eight loft sections.'
    )
    const sections = s.sections.map((p, i) => {
      check(p && (i === 0 || round(p.z) > round(s.sections[i - 1].z)), 'Order loft sections by increasing z.')
      return { ...section(p), x: coord(p.x ?? 0), y: coord(p.y ?? 0), z: coord(p.z) }
    })
    return { shape, sections, ruled: s.ruled === true }
  }
  if (shape === 'sweep') {
    check(Array.isArray(s.path) && s.path.length >= 2 && s.path.length <= 32, 'Use two to 32 path points.')
    const path = s.path.map((p, i) => vector(p, i && p?.length === 4 ? 4 : 2))
    return { shape, path, diameter: number(s.diameter) }
  }
  const through = s.through === true
  check(!through || s.op === 'subtract', 'Through is for cuts only.')
  return { ...section(s), ...(through ? { through } : { height: number(s.height) }) }
}

const sides = ['left', 'right', 'front', 'back', 'top', 'bottom']
function operation(s) {
  const op = s?.op
  if (op === 'handle') {
    const side = s.side ?? 'left'
    check(sides.slice(0, 4).includes(side), 'Choose left, right, front or back for the handle.')
    const diameter = number(s.diameter),
      span = number(s.span),
      reach = number(s.reach)
    check(
      span > diameter + 0.2 && reach > diameter + 0.2,
      'Leave room inside the handle. Increase span or reach.'
    )
    return { op, side, diameter, span, reach, z: coord(s.z), inset: number(s.inset ?? 2) }
  }
  if (op === 'fillet' || op === 'chamfer' || op === 'shell') {
    const target = s.target ?? 'top'
    check(
      sides.includes(target) || (op !== 'shell' && ['all', 'vertical'].includes(target)),
      'Choose a side for the edge or face selection.'
    )
    return { op, target, size: number(s.size) }
  }
  check(
    ['union', 'subtract', 'intersect'].includes(op),
    'Unknown CAD operation. Use union, subtract, intersect, handle, fillet, chamfer or shell.'
  )
  const out = {
    op,
    ...tool(s),
    at: vector(s.at ?? [0, 0, 0]),
    axis: axis(s.axis),
    roll: number(s.roll ?? 0, -360, 360)
  }
  if (s.repeat) {
    check(op !== 'intersect', 'Repeat only unions or subtractions.')
    const { count, step, angle, pivot, axis: direction } = s.repeat
    check(Number.isInteger(count) && count >= 2 && count <= 24, 'Repeat count must be 2 to 24.')
    check((step != null) !== (angle != null), 'Use either a repeat step or a repeat angle.')
    out.repeat = step
      ? { count, step: vector(step) }
      : { count, angle: number(angle, -360, 360), pivot: vector(pivot ?? [0, 0, 0]), axis: axis(direction) }
  }
  return out
}

function base(s) {
  if (!advanced.includes(s?.shape)) {
    if (Array.isArray(s?.features)) {
      check(
        !s.features.some((f) => f?.axis || f?.at || f?.repeat || f?.roll),
        'Use ops for oriented, positioned or repeated tools.'
      )
    }
    return classic(s && { ...s, features: s.features ?? [] })
  }
  check(!s.features?.length, 'Use ops for changes to a sphere, loft or revolved base.')
  const t = tool(s)
  let width, depth, height
  if (t.shape === 'sphere') width = depth = height = t.width
  if (t.shape === 'revolve') {
    const z = t.profile.map((p) => p[1])
    check(Math.min(...z) === 0 && t.angle === 360, 'Start the base profile at z=0 and revolve 360 degrees.')
    width = depth = Math.max(...t.profile.map((p) => p[0])) * 2
    height = Math.max(...z)
  }
  if (t.shape === 'loft') {
    check(
      t.sections[0].z === 0 && t.sections.every((p) => !p.x && !p.y && p.shape !== 'profile'),
      'Use centered disc, ellipse or box sections starting at z=0 for a loft base.'
    )
    width = Math.max(...t.sections.map((p) => p.width))
    depth = Math.max(...t.sections.map((p) => p.depth))
    height = t.sections.at(-1).z
  }
  return { ...t, width: number(width), depth: number(depth), height: number(height), features: [] }
}
export function validate(input) {
  check(!input?.operations, 'Use the ops array for CAD operations.')
  const d = base(input)
  if (input.ops === undefined) return d
  check(Array.isArray(input.ops) && input.ops.length <= 32, 'Use up to 32 CAD operations.')
  const ops = input.ops.map((s, i) => {
    try {
      return operation(s)
    } catch (e) {
      throw Error('Operation ' + (i + 1) + '. ' + e.message)
    }
  })
  check(
    ops.reduce((n, o) => n + (o.repeat?.count ?? 1), 0) <= 64,
    'Use up to 64 operations including repeated tools.'
  )
  if (ops.length) d.ops = ops
  return d
}
