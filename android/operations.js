import * as cad from 'replicad'

const directions = {
  X: [1, 0, 0],
  Y: [0, 1, 0],
  Z: [0, 0, 1],
  '-X': [-1, 0, 0],
  '-Y': [0, -1, 0],
  '-Z': [0, 0, -1]
}
const direction = (a) => (Array.isArray(a) ? a : directions[a])
const zero = [0, 0, 0]

function draw(points) {
  const p = cad.draw(points[0])
  for (const next of points.slice(1)) p.lineTo(next)
  return p.close()
}
function section(s) {
  if (s.shape === 'profile') return draw(s.points)
  if (s.shape === 'disc') return cad.drawCircle(s.width / 2)
  if (s.shape === 'ellipse')
    return s.width >= s.depth
      ? cad.drawEllipse(s.width / 2, s.depth / 2)
      : cad.drawEllipse(s.depth / 2, s.width / 2).rotate(90)
  return cad.drawRoundedRectangle(s.width, s.depth, s.radius)
}

function sweep(path, diameter, plane = 'XY') {
  const p = cad.draw(path[0])
  for (const next of path.slice(1)) {
    if (next.length === 4) p.threePointsArcTo(next.slice(2), next.slice(0, 2))
    else p.lineTo(next)
  }
  return p
    .done()
    .sketchOnPlane(plane)
    .sweepSketch((plane) => cad.drawCircle(diameter / 2).sketchOnPlane(plane))
}

function primitive(s, extent) {
  if (s.shape === 'sphere') return cad.makeSphere(s.width / 2)
  if (s.shape === 'revolve')
    return draw(s.profile).sketchOnPlane('XZ').revolve('Z', { origin: zero, angle: s.angle })
  if (s.shape === 'loft') {
    const [first, ...others] = s.sections.map((l) => section(l).sketchOnPlane('XY', [l.x, l.y, l.z]))
    return first.loftWith(others, { ruled: s.ruled })
  }
  if (s.shape === 'sweep') return sweep(s.path, s.diameter)
  return section(s)
    .sketchOnPlane('XY', [0, 0, s.through ? -extent : 0])
    .extrude(s.through ? extent * 2 : s.height)
}
export function advancedBase(d) {
  if (d.shape === 'sphere') return primitive(d).translateZ(d.width / 2)
  if (d.shape === 'revolve' || d.shape === 'loft') return primitive(d)
}

// Roll around local Z, rotate Z to the requested direction by the shortest
// rotation, then translate. For -Z the half turn is about world X.
function place(s, shape) {
  let extent
  if (s.through) {
    const limits = shape.boundingBox.bounds
    extent = 1 + Math.hypot(...s.at.map((x, i) => Math.max(...limits.map((p) => Math.abs(p[i] - x)))))
  }
  let part = primitive(s, extent)
  if (s.roll) part = part.rotate(s.roll, zero, 'Z')
  const [x, y, z] = direction(s.axis)
  const xy = Math.hypot(x, y)
  if (xy) part = part.rotate((Math.atan2(xy, z) * 180) / Math.PI, zero, [-y, x, 0])
  else if (z < 0) part = part.rotate(180, zero, 'X')
  return part.translate(s.at)
}

const limits = { left: [0, 0], right: [0, 1], front: [1, 0], back: [1, 1], bottom: [2, 0], top: [2, 1] }
function finish(s, shape) {
  function select(finder) {
    if (s.target === 'all') return finder
    if (s.target === 'vertical') return finder.inDirection('Z')
    const [axis, i] = limits[s.target]
    const plane = shape.boundingBox.bounds[i][axis]
    return finder.when(({ element }) =>
      element.boundingBox.bounds.every((p) => Math.abs(p[axis] - plane) < 0.001)
    )
  }
  if (s.op === 'shell' && !select(new cad.FaceFinder()).find(shape).length)
    throw Error('Choose a flat outside face to open.')
  return shape[s.op](s.size, select)
}

// A round bar with two tangent quarter bends in a vertical plane. Both
// mounting points must lie in the part. Avoid cutting through the inner wall.
function handle(s, shape) {
  const [axis, i] = limits[s.side]
  const [lo, hi] = shape.boundingBox.bounds
  const z0 = s.z - s.span / 2,
    z1 = s.z + s.span / 2,
    t = s.diameter / 2
  const outside = s.reach - t
  const radius = Math.min(s.span / 2, outside - 0.1)
  const a = outside - radius,
    k = radius / Math.SQRT2
  if (radius <= t) throw Error('Increase reach or reduce the grip diameter.')
  const path = [
    [-s.inset, z0],
    [a, z0],
    [a + k, z0 + radius - k, outside, z0 + radius]
  ]
  if (s.span > 2 * radius + 1e-6) path.push([outside, z1 - radius])
  path.push([a + k, z1 - radius + k, a, z1], [-s.inset, z1])
  const origin = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0]
  origin[axis] = i ? hi[axis] : lo[axis]
  for (const z of [z0, z1]) {
    const point = [...origin]
    point[axis] += i ? -s.inset : s.inset
    point[2] = z
    if (cad.measureVolume(shape.intersect(cad.makeSphere(0.05).translate(point))) < 0.00045)
      throw Error('Both handle ends must meet the side wall. Adjust z, span or inset.')
  }
  const angle = { left: 180, right: 0, front: -90, back: 90 }[s.side]
  let grip = sweep(path, s.diameter, 'XZ')
  if (angle) grip = grip.rotate(angle, zero, 'Z')
  return shape.fuse(grip.translate(origin))
}

function combine(shape, s) {
  const tool = place(s, shape),
    r = s.repeat
  for (let i = 0; i < (r?.count ?? 1); i++) {
    let copy = tool
    if (i)
      copy = r.step
        ? tool.clone().translate(r.step.map((n) => i * n))
        : tool.clone().rotate(i * r.angle, r.pivot, direction(r.axis))
    const before = cad.measureVolume(shape)
    shape =
      s.op === 'union' ? shape.fuse(copy) : s.op === 'subtract' ? shape.cut(copy) : shape.intersect(copy)
    if (Math.abs(cad.measureVolume(shape) - before) < 1e-7)
      throw Error('Tool ' + (i + 1) + ' did not change the solid. Check position and dimensions.')
  }
  return shape
}

export function checkSolid(shape) {
  const volume = cad.measureVolume(shape)
  if (shape.solids.length !== 1 || !Number.isFinite(volume) || volume <= 0)
    throw Error('Keep one connected solid. Check overlaps and cuts.')
  const oc = cad.getOC()
  const check = new oc.BRepCheck_Analyzer(shape.wrapped, true)
  try {
    if (!check.IsValid()) throw Error('Invalid solid. Check for intersecting faces or zero thickness.')
  } finally {
    check.delete()
  }
}

export function applyOperations(shape, ops = []) {
  for (const [i, s] of ops.entries()) {
    try {
      const before = cad.measureVolume(shape)
      if (s.op === 'handle') shape = handle(s, shape)
      else if (['fillet', 'chamfer', 'shell'].includes(s.op)) shape = finish(s, shape)
      else shape = combine(shape, s)
      checkSolid(shape)
      if (Math.abs(cad.measureVolume(shape) - before) < 1e-7)
        throw Error('No geometry changed. Check the selection.')
    } catch (e) {
      throw Error(
        'Operation ' + (i + 1) + ' (' + s.op + '). ' + (e?.message || 'Check dimensions and placement.')
      )
    }
  }
  return shape
}
