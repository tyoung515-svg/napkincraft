import { pockets, round } from './design.js'

// Group the marks into approximate rows and columns. The text supplies the real
// diameter, the marks choose a region and the layout, and the edges set the gaps.
function clusters(values, tolerance) {
  const groups = []
  for (const v of values.toSorted((a, b) => a - b)) {
    if (!groups.length || v - groups.at(-1) > tolerance) groups.push(v)
  }
  return groups
}
export function spaceHoles(d, marks, diameter) {
  if (!['box', 'tray'].includes(d.shape) || !marks.length || !diameter)
    throw Error('Mark the holes on one flat rectangular area and include a diameter in mm.')
  const regions = d.shape === 'tray' ? pockets(d) : [[0, 0, d.width, d.depth]]
  const region = regions.find(([x, y, w, b]) =>
    marks.every((s) => Math.abs(s.x - x) < w / 2 && Math.abs(s.y - y) < b / 2)
  )
  if (!region) throw Error('Mark the hole centers in one compartment so I can space them across it.')
  const [cx, cy, w, b] = region
  const tolerance = diameter * 0.65
  const cols = clusters(
    marks.map((m) => m.x),
    tolerance
  )
  const rows = clusters(
    marks.map((m) => m.y),
    tolerance
  )
  const cells = new Set(
    marks.map(
      (m) =>
        cols.findIndex((x) => Math.abs(x - m.x) <= tolerance) +
        ',' +
        rows.findIndex((y) => Math.abs(y - m.y) <= tolerance)
    )
  )
  if (cols.length * rows.length !== marks.length || cells.size !== marks.length)
    throw Error('I can’t tell how many rows and columns you want. Mark one spot per hole in a rough grid.')
  const gapX = (w - cols.length * diameter) / (cols.length + 1)
  const gapY = (b - rows.length * diameter) / (rows.length + 1)
  if (Math.min(gapX, gapY) <= 0)
    throw Error('Those holes won’t fit with space between them. Try a smaller diameter or fewer holes.')
  const radius = d.shape === 'tray' ? Math.min(d.radius * 0.68, w * 0.4, b * 0.4) : d.radius
  const grid = cols.flatMap((_, i) =>
    rows.map((_, j) => {
      const x = (i - (cols.length - 1) / 2) * (diameter + gapX)
      const y = (j - (rows.length - 1) / 2) * (diameter + gapY)
      if (
        Math.hypot(Math.max(0, Math.abs(x) - w / 2 + radius), Math.max(0, Math.abs(y) - b / 2 + radius)) +
          diameter / 2 >=
          radius &&
        Math.min(gapX, gapY) < radius
      )
        throw Error('The holes would run into rounded corners. Try a smaller diameter.')
      return { x: round(x + cx), y: round(y + cy), shape: 'disc', width: diameter, depth: diameter }
    })
  )
  return grid
}
