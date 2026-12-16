import { dims, pockets, round } from './design.js'

// Offline discussion only reads the active revision. It never invokes the planner or CAD.
export function discuss(rev, { text, strokes }) {
  const t = text.toLowerCase()
  const d = rev?.design
  const note =
    'I saved that in the project chat. Local tools can answer questions about dimensions, compartments and holes. For open-ended feedback, connect an MCP agent.'
  if (/^(hi|hey|hello|thanks|thank you)[!. ]*$/.test(t))
    return 'You can talk through ideas here. Chat keeps the model and your marks as they are. Choose Build when you want to make a revision.'
  if (!rev) {
    if (strokes.length)
      return (
        'I can see ' +
        strokes.length +
        ' sketch stroke' +
        (strokes.length === 1 ? '' : 's') +
        '. What should the overall width and thickness be? You can keep drawing while we discuss it.'
      )
    return 'I saved your idea. What does the part need to fit? A rough outline and one known dimension are a good starting point. Use Build to turn it into a solid.'
  }
  const cups = d?.features.filter((f) => f.op === 'cup') || []
  if (cups.length && /cup|hole|diameter|height|thick|size/.test(t)) {
    return (
      'There are ' +
      cups.length +
      ' closed-bottom cups. Their inner diameters are ' +
      cups.map((f) => f.width).join(', ') +
      ' mm and the heights above the floor are ' +
      cups.map((f) => f.height).join(', ') +
      ' mm.'
    )
  }
  const holes = d?.features.filter((f) => f.shape === 'disc' && f.op === 'cut') || []
  if (holes.length && /holes?|diameter|even|spacing|aligned|wrong/.test(t)) {
    const sizes = [...new Set(holes.map((f) => f.width))].sort((a, b) => a - b)
    const size =
      sizes.length === 1
        ? sizes[0] + ' mm in diameter'
        : 'between ' + sizes[0] + ' and ' + sizes.at(-1) + ' mm in diameter'
    const answer =
      'There ' +
      (holes.length === 1 ? 'is 1 round cut' : 'are ' + holes.length + ' round cuts') +
      ', ' +
      size +
      '.'
    return (
      answer +
      (sizes.length > 1
        ? ' To make them match, you can rebuild the original sketch with a single diameter and even spacing.'
        : '')
    )
  }
  if (d?.shape === 'tray' && /walls?|floor|bottom|base thickness|compartment|divider|pocket|inside/.test(t)) {
    const sizes = pockets(d).map(([, , w, b]) => round(w) + ' × ' + round(b) + ' mm')
    return (
      'The tray has ' +
      sizes.length +
      ' compartment' +
      (sizes.length === 1 ? '' : 's') +
      ' measuring ' +
      sizes.join(', ') +
      '. The pockets are ' +
      round(d.height - d.wall) +
      ' mm deep. The walls and floor are ' +
      d.wall +
      ' mm thick.'
    )
  }
  if (
    /size|big|dimensions?|tall|height|wide|width|depth|deep|thick|measure|how long|how large|what.*model/.test(
      t
    )
  ) {
    const boxes = rev.bodies.map((b) => b.bbox)
    const [w, b, h] = [0, 1, 2].map((i) =>
      round(Math.max(...boxes.map((q) => q.max[i])) - Math.min(...boxes.map((q) => q.min[i])))
    )
    return 'The current model is ' + w + ' mm wide, ' + b + ' mm deep and ' + h + ' mm tall.'
  }
  if (/how (can|do)|help|what can|how to/.test(t))
    return 'Chat lets you ask about this model or share a sketch. To edit, draw a mark, describe what it means and choose Build. For example, circle a spot and type “cut a 12 mm hole”.'
  if (strokes.length)
    return 'I kept your marks on the pad. Are they highlighting something to discuss, or showing where to add or remove material? Use Build with a specific instruction when you’re ready.'
  if (d && /make|change|cut|add|remove|resize|build/.test(t))
    return (
      'The current base measures ' +
      dims(d) +
      '. I saved your suggestion. Choose Build with the change you want when you’re ready.'
    )
  return note
}
