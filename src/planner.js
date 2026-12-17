import { plan } from './local.js'
import { bounds, round } from './design.js'
import { validate } from './portable.js'

export const sampleMug = validate({
  shape: 'disc',
  width: 84,
  height: 90,
  features: [{ op: 'pocket', shape: 'disc', width: 76, height: 84, x: 0, y: 0 }],
  ops: [{ op: 'handle', side: 'left', z: 45, span: 50, reach: 34, diameter: 10, inset: 2 }]
})

// A raised cup has an intact floor. Never substitute a post or a through-hole.
export function planPart(current, request) {
  const text = request.text.toLowerCase()
  // Preserve ordered CAD ops even when the shared offline planner only
  // understands the original base and vertical features.
  const ops = current?.ops || []
  const strokes = request.strokes || []
  if (
    !text.includes('?') &&
    !strokes.length &&
    !current &&
    /^(?:make (?:a )?)?(?:sample |example )?(?:coffee )?mug(?: with (?:a )?handle)?$/.test(text.trim())
  ) {
    return {
      design: sampleMug,
      color: '#f5bb20',
      message:
        'An 84 mm mug with a 4 mm wall, 6 mm floor and an upright left handle. Try “move handle to right”.'
    }
  }
  if (
    current &&
    !strokes.length &&
    !text.includes('?') &&
    /^(?:add (?:an? )?(?:upright )?(?:(?:left|right|front|back) )?handle|move handle to (?:the )?(?:left|right|front|back)|remove handle)$/.test(
      text.trim()
    )
  ) {
    const existing = ops.find((o) => o.op === 'handle')
    if (!existing && !text.startsWith('add')) throw Error('This part has no upright handle to edit.')
    const side = text.match(/\b(left|right|front|back)\b/)?.[1] ?? 'left'
    const remove = text.startsWith('remove')
    const height = current.height
    const handle = existing ?? {
      op: 'handle',
      z: height / 2,
      span: height * 0.55,
      reach: height * 0.38,
      diameter: height * 0.11,
      inset: 2
    }
    const next = [...ops]
    if (existing) next.splice(next.indexOf(existing), 1, ...(remove ? [] : [{ ...handle, side }]))
    else next.push({ ...handle, side })
    return {
      design: validate({ ...current, ops: next }),
      message: remove ? 'Removed the upright handle.' : 'Placed the upright handle on the ' + side + '.'
    }
  }
  if (current && request.onSolid && !strokes.length) {
    const match = text
      .trim()
      .match(/^(?:(?:add|cut|drill) (?:a )?)?cent(?:er|re) (?:through )?hole (\d+(?:\.\d+)?)\s*mm\.?$/)
    if (match) {
      const { min, max } = request.onSolid
      const width = Number(match[1])
      const at = min.map((value, i) => (value + max[i]) / 2)
      const cut = { op: 'subtract', shape: 'disc', width, at, axis: 'Z', through: true }
      return {
        design: validate({ ...current, ops: [...ops, cut] }),
        message: 'Drilled a ' + width + ' mm through hole from the top at the center of the imported bounds.'
      }
    }
  }
  if (current && strokes.some((s) => s.normal && (request.onSolid || s.normal[2] < 0.98))) {
    const diameter = Number(text.match(/([\d.]+)\s*mm/i)?.[1])
    if (
      !diameter ||
      !/\b(holes?|drill|bore)\b/.test(text) ||
      text.includes('?') ||
      /\b(blind|shallow|deep|pocket|stop|don.t|without)\b/.test(text) ||
      strokes.some((s) => !s.hit || !s.normal || s.tool !== 'circle')
    )
      throw Error(
        'For a through hole, mark a circle on the face and specify a diameter, like “8 mm hole”. Use a connected AI for other side edits.'
      )
    const cuts = strokes.map((s) => ({
      op: 'subtract',
      shape: 'disc',
      width: diameter,
      at: s.hit,
      axis: s.normal,
      through: true
    }))
    return {
      design: validate({ ...current, ops: [...ops, ...cuts] }),
      message: 'Drilled through the marked face at ' + diameter + ' mm diameter.'
    }
  }
  if (['revolve', 'loft', 'sphere'].includes(current?.shape))
    throw Error('Use a connected AI for this base or mark a side for a through hole.')
  if (!/\bcups?\b/.test(text)) {
    const reply = plan(current, request)
    if (ops.length && reply.design) reply.design = validate({ ...reply.design, ops })
    return reply
  }

  if (!current || !request.strokes.length || !/^.*\b(add|make|build|put)\b/.test(text) || text.includes('?'))
    throw Error('Mark a circle on the part and choose Build with “add a 20 mm cup”. Use Chat for questions.')
  const features = request.strokes.map(({ tool, points, hit }) => {
    const floor = current.shape === 'tray' ? current.wall : current.height
    if (!hit || Math.abs(hit[2] - floor) > 0.05 || !['circle', 'pen'].includes(tool))
      throw Error('Use the circle tool on a tray floor or the top of the part.')
    const { x, y, width, depth } = bounds(points)
    if (
      tool === 'pen' &&
      (points.length < 6 ||
        Math.hypot(...points[0].map((n, i) => n - points.at(-1)[i])) > Math.min(width, depth) * 0.3)
    )
      throw Error('Close each outline or use the circle tool.')
    const opening =
      Number(text.match(/([\d.]+)\s*mm\s*(?:wide |diameter )?cups?/)?.[1]) || round((width + depth) / 2)
    const height =
      Number(text.match(/([\d.]+)\s*mm\s*(?:high|tall)/)?.[1]) ||
      Math.min(18, current.shape === 'tray' ? current.height - floor : 18)
    return { shape: 'disc', op: 'cup', x, y, width: opening, height, wall: 2 }
  })
  const design = validate({ ...current, features: [...current.features, ...features] })
  return {
    design,
    message:
      'Added ' +
      features.length +
      ' closed-bottom ' +
      (features.length === 1 ? 'cup' : 'cups') +
      ' with 2 mm walls. Choose Measure to check the openings.'
  }
}
