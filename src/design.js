// The same small, data-only vocabulary is used by the pad, the planners and the CAD compiler.
export const example = {
  shape: 'tray',
  width: 180,
  depth: 112,
  height: 28,
  radius: 16,
  wall: 5,
  layout: 'three',
  features: []
}
export const round = (x) => Math.round(x * 100) / 100
export const dims = (d) => [d.width, d.depth, d.height].map(round).join(' × ') + ' mm'
export function bounds(points) {
  const x = points.map((p) => p[0]),
    y = points.map((p) => p[1])
  const l = Math.min(...x),
    r = Math.max(...x),
    b = Math.min(...y),
    t = Math.max(...y)
  return { x: (l + r) / 2, y: (b + t) / 2, width: r - l, depth: t - b }
}
export function pockets({ width: w, depth: d, wall: m, layout }) {
  const a = w - 2 * m,
    b = d - 2 * m,
    half = (b - m) / 2
  if (layout === 'open') return [[0, 0, a, b]]
  if (layout === 'three') {
    const left = (a - m) * 0.6,
      right = a - m - left
    return [
      [(left - a) / 2, 0, left, b],
      ...[-1, 1].map((i) => [(a - right) / 2, (i * (half + m)) / 2, right, half])
    ]
  }
  const both = layout === 'four',
    col = (a - m) / 2
  return [-1, 1].flatMap((i) =>
    (both ? [-1, 1] : [0]).map((j) => [(i * (col + m)) / 2, (j * (half + m)) / 2, col, both ? half : b])
  )
}

function number(n, min = 0.2, max = 2000) {
  if (!Number.isFinite(n) || n < min || n > max)
    throw Error('Use dimensions between ' + min + ' and ' + max + ' mm.')
  return round(n)
}
function shape(s, base) {
  const allowed = ['box', 'disc', 'profile']
  if (base) allowed.push('tray')
  if (!s || !allowed.includes(s.shape)) throw Error('Try a box, disc, tray or a single closed outline.')
  const obj = { shape: s.shape, width: number(s.width), height: number(s.height) }
  obj.depth = s.shape === 'disc' ? obj.width : number(s.depth)
  if (s.shape === 'profile') {
    if (!Array.isArray(s.outline) || s.outline.length < 3 || s.outline.length > 64)
      throw Error('Try a simpler closed outline.')
    obj.outline = s.outline.map((p) => [number(p[0], -0.5, 0.5), number(p[1], -0.5, 0.5)])
  }
  return obj
}
export function validate(s) {
  if (s?.shape === 'square') {
    const width = number(s.width, 80, 250)
    const wall = number(s.wall ?? 16, 10, Math.min(28, width / 5))
    if (s.features?.length)
      throw Error('This square supports leg length, rail width, thickness and glue relief.')
    return {
      shape: 'square',
      width,
      depth: width,
      height: number(s.height, 8, 60),
      wall,
      relief: number(s.relief ?? 14, 6, wall + 3),
      features: []
    }
  }
  const d = shape(s, true)
  const min = Math.min(d.width, d.depth)
  d.radius = ['box', 'tray'].includes(s.shape) ? number(s.radius ?? 0, 0, min / 2 - 0.01) : 0
  if (s.shape === 'tray') {
    d.wall = number(s.wall, 0.5, Math.min(min / 5, d.height - 0.2))
    if (!['open', 'pair', 'three', 'four'].includes(s.layout)) throw Error('Choose one to four compartments.')
    d.layout = s.layout
    if (d.radius > min / 4) throw Error('Try a smaller corner radius for this tray.')
  }
  if (!Array.isArray(s.features) || s.features.length > 20)
    throw Error('This pad supports up to 20 extra shapes.')
  d.features = s.features.map((f) => {
    if (!['join', 'cut', 'cup', 'pocket'].includes(f.op))
      throw Error('Choose join, cut, cup or pocket for each mark.')
    const out = { ...shape(f, false), x: number(f.x, -2000, 2000), y: number(f.y, -2000, 2000), op: f.op }
    if (f.op === 'cup' || f.op === 'pocket') {
      if (f.shape !== 'disc') throw Error('Use a circular profile for a cup or pocket.')
      if (f.op === 'cup') out.wall = number(f.wall ?? 2, 0.2, 100)
      const floor = d.shape === 'tray' ? d.wall : d.height
      if (f.op === 'pocket' && f.height >= floor)
        throw Error('That recess goes through the floor. Choose a shallower depth or use a raised cup.')
    }
    return out
  })
  return d
}

export const clampingSquare = validate({ shape: 'square', width: 120, height: 24, wall: 16, relief: 14 })
