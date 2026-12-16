// All dimensions are in mm. Center the stock square about the XY origin.
// The outer X- and Y-minimum faces register against the insides of the boards.
export function jigCommands({ width: L, height: H, wall: rail, relief }) {
  const commands = []
  const add = (command, params = {}) => commands.push({ command, params })
  const half = L / 2,
    tip = rail + 4
  const end = L + tip - rail - 2 - rail
  const outer = [
    [relief, 0],
    [L, 0],
    [L, tip],
    [tip, L],
    [0, L],
    [0, relief]
  ]
  const inner = [
    [rail, rail],
    [end, rail],
    [rail, end]
  ]
  const point = ([x, y], z) => [x - half, y - half, z]
  const mids = (loop, z) =>
    loop.map(([x, y], i) => {
      const [u, v] = loop[(i + 1) % loop.length]
      return point([(x + u) / 2, (y + v) / 2], z)
    })
  add('parameters.add', { name: 'PartHeight', expression: H + ' mm' })
  add('sketch.create', { plane: 'XY', name: 'SquareLayout' })
  for (const loop of [outer, inner])
    add('sketch.line', { points: loop.map(([x, y]) => [x - half, y - half]), closed: true })
  add('sketch.finish')
  add('solid.extrude', { distance: 'PartHeight', name: 'ClampingSquare' })
  add('solid.fillet', { edges: inner.map((p) => point(p, H / 2)), radius: 5, name: 'ClampClearance' })
  add('solid.fillet', { edges: outer.map((p) => point(p, H / 2)), radius: 2, name: 'EdgeRounds' })
  // Both loops are tangent chains after rounding. Ease the bed edge for first-layer flare.
  add('solid.chamfer', {
    edges: [0, H].flatMap((z) => [mids(outer, z)[0], mids(inner, z)[0]]),
    distance: 0.6,
    name: 'EdgeBreak'
  })
  return { commands }
}

// The square and its floor print as one piece. Two loose shoes face the stock.
// The 8 mm floor raises the contact surfaces. The screw axes are 12 mm above it.
export function clampCommands(square, board = 18) {
  if (
    square?.shape !== 'square' ||
    square.width !== 120 ||
    square.height !== 24 ||
    square.wall !== 16 ||
    square.relief !== 14
  )
    throw Error('The clamp starter fits the original 120 mm square. Use modeling steps for other sizes.')
  if (!Number.isFinite(board) || board < 12 || board > 25)
    throw Error('The starter clamp fits 12 to 25 mm boards.')
  const { commands } = jigCommands({ ...square, height: 32 })
  commands.find((c) => c.command === 'solid.extrude').params.body_name = 'CornerClamp'
  const add = (command, params = {}) => commands.push({ command, params })
  add('sketch.create', { plane: 'XY', name: 'FloorLayout' })
  add('sketch.line', {
    points: [
      [-122, -98],
      [-98, -122],
      [18, -122],
      [30, -96],
      [56, -96],
      [56, -52],
      [-52, -52],
      [-52, 56],
      [-96, 56],
      [-96, 30],
      [-122, 18]
    ],
    closed: true
  })
  add('sketch.finish')
  add('solid.extrude', { distance: 8, operation: 'join', name: 'Floor' })
  add('solid.cylinder', {
    base: [-60, -60, -1],
    height: 10,
    diameter: 18,
    operation: 'cut',
    name: 'GlueDrain'
  })
  for (const side of ['X', 'Y']) {
    const pair = (x, y) => (side === 'X' ? [x, y] : [y, x])
    const tower = (x, y, z, a, b, height, operation, name) =>
      add('solid.box', {
        corner: [...pair(x, y), z],
        length: pair(a, b)[0],
        width: pair(a, b)[1],
        height,
        operation,
        name: side + name
      })
    tower(-122, -37, 7, 16, 54, 25, 'join', 'Fence')
    // The nut drops in from above with two flats vertical.
    tower(-112.8, -16.75, 12.25, 7.8, 13.5, 21, 'cut', 'NutSeat')
    add('solid.cylinder', {
      base: [...pair(-123, -10), 20],
      axis: side,
      diameter: 9,
      height: 19,
      operation: 'cut',
      name: side + 'ScrewClearance'
    })
  }
  const base = structuredClone(commands)
  add('parameters.add', { name: 'BoardThickness', expression: board + ' mm' })
  for (const side of ['X', 'Y']) {
    const pair = (x, y) => (side === 'X' ? [x, y] : [y, x])
    const name = side + 'Pad'
    add('solid.box', {
      corner: [...pair('-69 mm - BoardThickness', -25), 8.25],
      length: pair(9, 30)[0],
      width: pair(9, 30)[1],
      height: 23.5,
      operation: 'new',
      body_name: name
    })
    add('solid.cylinder', {
      base: [...pair('-70 mm - BoardThickness', -10), 20],
      axis: side,
      diameter: 10,
      height: 4,
      operation: 'cut',
      targets: [name],
      name: side + 'Socket'
    })
  }
  return { commands, base }
}
export const padOnBed = [
  {
    command: 'solid.box',
    params: { corner: [0, 0, 0], length: 30, width: 23.5, height: 9, body_name: 'PressurePad' }
  },
  { command: 'solid.cylinder', params: { base: [15, 11.75, 6], diameter: 10, height: 4, operation: 'cut' } }
]
