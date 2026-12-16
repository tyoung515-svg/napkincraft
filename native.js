// Translate validated portable operations to editable SolidCraft sketches and features.
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  zero = [0, 0, 0]
const mul = (v, n) => v.map((x) => x * n)
const add = (a, b) => a.map((x, i) => x + b[i])
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const unit = (v) => mul(v, 1 / Math.hypot(...v))
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d]
const axis = (v) => (Array.isArray(v) ? unit(v) : mul({ X, Y, Z }[v.at(-1)], v.startsWith('-') ? -1 : 1))
function rotate(v, n, angle) {
  const t = (angle * Math.PI) / 180,
    c = Math.cos(t)
  return add(add(mul(v, c), mul(cross(n, v), Math.sin(t))), mul(n, (1 - c) * dot(v, n)))
}
const cmd = (command, params = {}) => ({ command, params })
const sides = { left: [0, 0], right: [0, 1], front: [1, 0], back: [1, 1], bottom: [2, 0], top: [2, 1] }

function finish(s, box, mesh) {
  const side = sides[s.target]
  const pts = (indices) => indices.map((i) => mesh.positions[i])
  const onPlane = (points) =>
    points.length > 0 &&
    points.every((p) => Math.abs(p[side[0]] - (side[1] ? box.max : box.min)[side[0]]) < 0.001)
  if (s.op === 'shell') {
    const faces = mesh.faces.filter((f) => onPlane(pts(f.triangles.flat()))).map((f) => f.name)
    if (!faces.length) throw Error('Choose a flat outside face to open.')
    return cmd('solid.shell', { thickness: s.size, faces })
  }
  const edges = mesh.edges
    .map((e) => pts(e.path))
    .filter(
      (p) =>
        p.length > 1 &&
        (side
          ? onPlane(p)
          : s.target === 'all' || p.every((v) => Math.hypot(v[0] - p[0][0], v[1] - p[0][1]) < 0.001))
    )
    .map((p) => (p.length === 2 ? mul(add(...p), 0.5) : p[Math.floor(p.length / 2)]))
  if (!edges.length) throw Error('No edges matched the selection.')
  return cmd('solid.' + s.op, { edges, [s.op === 'fillet' ? 'radius' : 'distance']: s.size })
}
function handle(s, box) {
  const [k, i] = sides[s.side],
    z = s.z - s.span / 2
  const at = mul(add(box.min, box.max), 0.5)
  at[k] = (i ? box.max : box.min)[k]
  at[2] = z
  const reach = s.reach - s.diameter / 2,
    r = Math.min(s.span / 2, reach - 0.1)
  if (r <= s.diameter / 2 || s.span + z > box.max[2] || z < box.min[2])
    throw Error('Check the handle size and attachment heights.')
  const x = reach - r,
    q = r / Math.SQRT2
  const path = [
    [-s.inset, 0],
    [x, 0]
  ]
  if (2 * r === s.span) path.push([reach, r, x, s.span])
  else path.push([x + q, r - q, reach, r], [reach, s.span - r], [x + q, s.span - r + q, x, s.span])
  path.push([-s.inset, s.span])
  const outward = mul(k ? Y : X, i ? 1 : -1)
  return {
    shape: 'sweep',
    op: 'union',
    at,
    path,
    diameter: s.diameter,
    frame: [outward, Z, cross(outward, Z)]
  }
}
export function nativeSteps(op, index, box, mesh) {
  if (mesh) return [finish(op, box, mesh)]
  const s = op.op === 'handle' ? handle(op, box) : op
  const operation = { union: 'join', subtract: 'cut', intersect: 'intersect', new: 'new' }[s.op]
  const commands = []
  const emit = (name, params) => commands.push(cmd(name, params))
  const normal = axis(s.axis ?? 'Z'),
    side = cross(Z, normal)
  const tilt = (Math.acos(Math.max(-1, Math.min(1, normal[2]))) * 180) / Math.PI
  const frame =
    s.frame ??
    [X, Y, Z].map((v) => rotate(rotate(v, Z, s.roll ?? 0), Math.hypot(...side) ? unit(side) : X, tilt))
  for (let i = 0; i < (s.repeat?.count ?? 1); i++) {
    let [u, v, n] = frame,
      at = s.at ?? zero
    const r = s.repeat
    if (i && r.step) at = add(at, mul(r.step, i))
    else if (i) {
      const spin = (p) => rotate(p, axis(r.axis), i * r.angle)
      at = add(r.pivot, spin(add(at, mul(r.pivot, -1))))
      ;[u, v, n] = frame.map(spin)
    }
    const origin = (x, y, z = 0) => add(at, add(add(mul(u, x), mul(v, y)), mul(n, z)))
    const sketch = (suffix, o = at, x = u, y = v) => {
      const name = 'NC' + index + '_' + i + '_' + suffix
      emit('sketch.create', { name, plane: { origin: o, x_dir: x, y_dir: y } })
      return name
    }
    function section(p) {
      const a = p.width / 2,
        b = p.depth / 2
      if (p.shape === 'disc') emit('sketch.circle.center', { center: [0, 0], diameter: p.width })
      else if (p.shape === 'ellipse')
        emit('sketch.ellipse', {
          center: [0, 0],
          major: a >= b ? [a, 0] : [0, b],
          minor_radius: Math.min(a, b)
        })
      else if (p.radius) emit('sketch.rectangle.rounded', { p0: [-a, -b], p1: [a, b], radius: p.radius })
      else
        emit('sketch.line', {
          points: p.points ?? [
            [-a, -b],
            [a, -b],
            [a, b],
            [-a, b]
          ],
          closed: true
        })
      emit('sketch.finish')
    }
    if (s.shape === 'sphere') emit('solid.sphere', { center: at, diameter: s.width, operation })
    else if (s.shape === 'revolve') {
      const name = sketch('Turn', at, u, n)
      emit('sketch.line', { points: s.profile, closed: true })
      emit('sketch.finish')
      emit('solid.revolve', { sketch: name, axis: { origin: at, dir: n }, angle: s.angle, operation })
    } else if (s.shape === 'loft') {
      if (s.ruled && s.sections.length > 2) throw Error('Use STEP for a multi-section ruled loft.')
      const sections = s.sections.map((p, j) => {
        const name = sketch('Layer' + j, origin(p.x, p.y, p.z))
        section(p)
        return { sketch: name }
      })
      emit('solid.loft', { sections, operation })
    } else if (s.shape === 'sweep') {
      const path_sketch = sketch('Path'),
        path = []
      const first = s.path[0]
      let start = first
      for (const p of s.path.slice(1)) {
        const id = 'seg' + (path.length + 1),
          end = p.slice(-2)
        path.push(id)
        if (p.length === 4) emit('sketch.arc.three_point', { start, through: p.slice(0, 2), end, id })
        else emit('sketch.line', { points: [start, end], ids: [id] })
        start = end
      }
      emit('sketch.finish')
      const delta = (p) => add(origin(...p), mul(origin(...first), -1))
      let tangent = delta(s.path[1].slice(0, 2))
      if (s.path[1].length === 4) {
        const a = tangent,
          b = delta(s.path[1].slice(2)),
          c = cross(a, b)
        const center = add(mul(cross(b, c), dot(a, a)), mul(cross(c, a), dot(b, b)))
        tangent = cross(c, mul(center, -1))
      }
      if (!Math.hypot(...tangent)) throw Error('Check the first sweep segment.')
      const profile = sketch('Grip', origin(...first), n, unit(cross(tangent, n)))
      emit('sketch.circle.center', { center: [0, 0], diameter: s.diameter })
      emit('sketch.finish')
      emit('solid.sweep', { sketch: profile, path_sketch, path, operation })
    } else {
      const extent = s.through
        ? 1 + Math.hypot(...at.map((x, j) => Math.max(Math.abs(box.min[j] - x), Math.abs(box.max[j] - x))))
        : 0
      const base = add(at, mul(n, -extent)),
        height = extent ? extent * 2 : s.height
      if (s.shape === 'disc') emit('solid.cylinder', { base, axis: n, diameter: s.width, height, operation })
      else {
        const name = sketch('Profile', base)
        section(s)
        emit('solid.extrude', { sketch: name, distance: height, operation })
      }
    }
  }
  return commands
}
