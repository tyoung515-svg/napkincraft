import { spaceHoles } from './spacing.js'
import { bounds, validate, round, dims } from './design.js'

function simplify(points, tol) {
  const [x, y] = points[0],
    [a, b] = points.at(-1)
  const dx = a - x,
    dy = b - y,
    len = dx * dx + dy * dy
  let far = tol,
    split = 0
  points.forEach(([u, v], i) => {
    const t = len ? Math.max(0, Math.min(1, ((u - x) * dx + (v - y) * dy) / len)) : 0
    const dist = Math.hypot(u - x - t * dx, v - y - t * dy)
    if (dist > far) {
      far = dist
      split = i
    }
  })
  return split
    ? [...simplify(points.slice(0, split + 1), tol).slice(0, -1), ...simplify(points.slice(split), tol)]
    : [points[0], points.at(-1)]
}
function recognize({ points, tool }) {
  const { x, y, width, depth } = bounds(points)
  if (Math.min(width, depth) < 0.001) return null
  const p = points.map(([u, v]) => [(u - x) / width, (v - y) / depth])
  const [u, v] = p[0],
    [a, b] = p.at(-1)
  const size = { x, y, width, depth }
  if (tool === 'rect') return { ...size, shape: 'box' }
  if (tool === 'circle') return { ...size, shape: 'disc' }
  if (p.length < 4 || Math.hypot(u - a, v - b) > 0.35) return null
  const avg = (fn) => p.reduce((n, q) => n + fn(...q), 0) / p.length
  // Sparsely sampled triangles can have every vertex on the bounding rectangle.
  const coverage =
    Math.abs(
      p.reduce((sum, [x, y], i) => {
        const [a, b] = p[(i + 1) % p.length]
        return sum + x * b - y * a
      }, 0)
    ) / 2
  if (coverage > 0.87 && avg((x, y) => Math.abs(Math.max(Math.abs(x), Math.abs(y)) - 0.5)) < 0.045)
    return { ...size, shape: 'box' }
  if (coverage > 0.65 && avg((x, y) => Math.abs(Math.hypot(x, y) - 0.5)) < 0.06)
    return { ...size, shape: 'disc' }
  const poly = simplify([...p, p[0]], 0.025).slice(0, -1)
  return { ...size, shape: 'profile', outline: poly }
}
function layout(t) {
  if (/four|4 (?:pocket|section|compartment)/.test(t)) return 'four'
  if (/three|3 (?:pocket|section|compartment)/.test(t)) return 'three'
  if (/two|2 (?:pocket|section|compartment)|split/.test(t)) return 'pair'
  if (/one (?:pocket|section|compartment)|open tray|remove .*divider|no divider/.test(t)) return 'open'
}
export function plan(current, { text = '', strokes = [] }) {
  const t = text.toLowerCase().replaceAll('×', 'x')
  const size = t.match(/([\d.]+)\s*(?:mm)?\s*x\s*([\d.]+)(?:\s*(?:mm)?\s*x\s*([\d.]+))?/)
  function val(words) {
    const a = t.match(new RegExp('([0-9.]+) *(?:mm)? *(?:' + words + ')\\b'))
    const b = t.match(new RegExp('(?:' + words + ') *(?:to|of|=)? *([0-9.]+)'))
    return Number((a || b)?.[1]) || undefined
  }
  const height = val('high|tall|thick|height|thickness|higher|taller')
  const width = val('width|wide|wider'),
    depth = val('deep|depth|deeper')
  if (
    t.includes('?') ||
    /^(what|why|how|would|should|could|can|do you|is it|are we)\b|\b(don't|don’t|do not|without changing|just asking|no changes?)\b/.test(
      t
    )
  )
    throw Error(
      'That sounds like a question or a note. Choose Chat to discuss it without changing the model.'
    )
  if (current?.shape === 'square') {
    if (strokes.length) throw Error('Local jig edits use dimensions. Try “100 mm legs” or “20 mm thick”.')
    const jig = validate({
      ...current,
      width: val('legs?|long') || width || current.width,
      height: height || current.height,
      wall: val('rails?') || current.wall,
      relief: val('relief|setback') || current.relief
    })
    if (JSON.stringify(current) === JSON.stringify(jig))
      throw Error('Specify a leg length, thickness, rail width or glue relief in mm.')
    return {
      design: jig,
      message:
        'The square now measures ' +
        dims(jig) +
        ' with ' +
        jig.wall +
        ' mm rails and ' +
        jig.relief +
        ' mm of glue relief.'
    }
  }
  let shapes = strokes
    .map(recognize)
    .filter(Boolean)
    .sort((a, b) => b.width * b.depth - a.width * a.depth)
  const even = /\b(even(?:ly)?|uniform(?:ly)?|equally|equidistant)\b/.test(t)
  const wantsHoles = /\b(holes?|bores?)\b/.test(t)
  const diameter =
    val('diameter') ||
    Number(t.match(/(\d+(?:\.\d+)?)\s*mm\s*(?:round |evenly spaced )?(?:holes?|bores?)\b/)?.[1]) ||
    Number(t.match(/(?:diameter|holes?)(?: of| at| to| with)? *(\d+(?:\.\d+)?) *mm/)?.[1])
  const countMatch = t.match(
    /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:\d+(?:\.\d+)?\s*mm\s+)?(?:round |evenly spaced )?holes?\b/
  )
  const count =
    countMatch &&
    (Number(countMatch[1]) ||
      'zero one two three four five six seven eight nine ten'.split(' ').indexOf(countMatch[1]))
  if (current && strokes.length) {
    if (!/\b(cut|drill|holes?|bores?|add|raise|posts?|pegs?|boss|extrude)\b/.test(t))
      throw Error('What should the marks mean? Say “cut” or “add”, or use Chat to discuss the sketch.')
    if (
      shapes.length !== strokes.length ||
      strokes.some(
        (s) => s.hit && Math.abs(s.hit[2] - (current.shape === 'tray' ? current.wall : current.height)) > 0.05
      )
    )
      throw Error(
        'Local edits need closed marks on the top surface or on a tray floor. Use MCP for side views or annotations.'
      )
    if (wantsHoles && count && count !== shapes.length)
      throw Error('I counted ' + shapes.length + ' marks for ' + count + ' holes. Mark each center once.')
    if (wantsHoles && diameter)
      shapes = shapes.map((s) => ({ ...s, shape: 'disc', width: diameter, depth: diameter }))
    if (even) shapes = spaceHoles(current, shapes, wantsHoles && diameter)
  }
  if (current && !strokes.length && (even || count > 1))
    throw Error('Mark the hole centers in the area you want to use.')
  let d = structuredClone(current),
    scale = 1,
    origin = { x: 0, y: 0 },
    change = ''
  if (!d) {
    const drawn = shapes.shift()
    origin = drawn || origin
    const shape = /tray|organi[sz]er/.test(t)
      ? 'tray'
      : /disc|disk|cylinder|puck|washer/.test(t)
        ? 'disc'
        : drawn?.shape || (/box|block|plate|square|rectangle/.test(t) ? 'box' : null)
    if (!shape)
      throw Error('Draw a closed outline, or describe a simple part like “a 100 x 60 x 8 mm plate”.')
    const w = width || Number(size?.[1]) || val('diameter') || 100
    scale = drawn ? w / drawn.width : 1
    const b = depth || Number(size?.[2]) || (drawn ? drawn.depth * scale : /square/.test(t) ? w : w * 0.65)
    const h = height || Number(size?.[3]) || (shape === 'tray' ? 25 : 10)
    d = {
      shape,
      width: w,
      depth: b,
      height: h,
      wall: Math.min(4, h / 3, b / 8, w / 8),
      layout: layout(t) || 'open',
      radius: shape === 'tray' ? Math.min(w, b) * 0.12 : 0,
      features: []
    }
    if (shape === 'profile') d.outline = drawn.outline
    change =
      'I built a ' +
      { tray: 'tray', disc: 'round part', box: 'rectangular part', profile: 'solid from your outline' }[shape]
  } else if (!shapes.length && !/hole|cut|peg|post/.test(t)) {
    const before = JSON.stringify(d)
    if (width || size) d.width = width || Number(size[1])
    if (depth || size) d.depth = depth || Number(size[2])
    if (height || size?.[3]) d.height = height || Number(size[3])
    if (!height && /taller|higher|double .*height/.test(t)) d.height *= t.includes('double') ? 2 : 1.25
    if (!height && /shorter|lower/.test(t)) d.height *= 0.75
    if (!width && /wider/.test(t)) d.width *= 1.2
    if (d.shape === 'tray' && layout(t)) d.layout = layout(t)
    if (/remove (?:the )?last/.test(t)) d.features.pop()
    if (before !== JSON.stringify(d))
      change = 'I updated the ' + (d.layout && layout(t) ? 'compartments' : 'model')
  }
  if (!shapes.length && /round|radius|softer|sharp/.test(t) && ['tray', 'box'].includes(d.shape)) {
    d.radius = /sharp/.test(t)
      ? 0
      : val('radius') || Math.min(Math.min(d.width, d.depth) * 0.24, (d.radius || 4) * 1.5)
    change = 'I set the corner radius to ' + round(d.radius) + ' mm'
  }
  if (d.shape === 'tray' && val('wall|walls')) {
    d.wall = val('wall|walls')
    change = 'I adjusted the walls and base'
  }
  if (current && !shapes.length && /hole|peg|post/.test(t) && !t.includes('remove')) {
    if (strokes.length || !/cent(?:er|re)/.test(t))
      throw Error('Draw a circle where you want the hole or post, or say “center hole”.')
    shapes.push({ shape: 'disc', x: 0, y: 0, width: 8, depth: 8 })
  }
  if (shapes.length) {
    const scaleY = !current && origin.depth && d.shape !== 'disc' ? d.depth / origin.depth : scale
    const op = /add|raise|post|peg|boss|extrude/.test(t) && !/hole|cut/.test(t) ? 'join' : 'cut'
    for (const s of shapes) {
      const width =
        (wantsHoles && diameter) || val(current ? 'diameter|peg|post|wide' : 'peg|post') || s.width * scale
      d.features.push({
        ...s,
        op,
        width,
        depth: s.depth * scaleY,
        height: height || 10,
        x: (s.x - origin.x) * scale,
        y: (s.y - origin.y) * scaleY
      })
    }
    change =
      wantsHoles && diameter && op === 'cut'
        ? 'I cut ' +
          shapes.length +
          (even ? ' evenly spaced' : '') +
          ' hole' +
          (shapes.length === 1 ? '' : 's') +
          ' with a diameter of ' +
          diameter +
          ' mm'
        : (op === 'cut' ? 'I cut through the part at ' : 'I added raised shapes at ') +
          shapes.length +
          ' marked spot' +
          (shapes.length > 1 ? 's' : '')
  }
  if (!change)
    throw Error(
      'Try “make it 35 mm tall”, or draw a closed shape and say “cut” or “add”. For other ideas, switch to MCP.'
    )
  const design = validate(d)
  return { design, message: change + '. The base measures ' + dims(design) + '.' }
}
