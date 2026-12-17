import { phone } from './platform.js'
import { round } from './design.js'
const colors = [
  '#25283b',
  '#ec554e',
  '#6450e8',
  '#1ba885',
  '#ff922d',
  '#2681dd',
  '#ffc62b',
  '#ed6faf',
  '#ffffff'
]
export function pad(canvas, mesh, view, changed) {
  const ctx = canvas.getContext('2d')
  let photo,
    strokes = [],
    active,
    tool = 'pen',
    color,
    history = [],
    future = []
  // Only the automatic pencil follows the paper. Explicit swatches stay literal.
  const dark = () => document.documentElement.dataset.theme === 'dark'
  const inkColor = (choice) => choice ?? (dark() ? colors.at(-1) : colors[0])
  const pos = (e) => {
    const r = canvas.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
  }
  function path(s) {
    const p = new Path2D(),
      pts = s.uv.map(([u, v]) => [u * canvas.width, v * canvas.height])
    const [x, y] = pts[0],
      [a, b] = pts.at(-1)
    if (s.tool === 'rect') p.rect(x, y, a - x, b - y)
    else if (s.tool === 'circle')
      p.arc((x + a) / 2, (y + b) / 2, Math.hypot(x - a, y - b) / 2, 0, 2 * Math.PI)
    else {
      p.moveTo(x, y)
      for (const point of pts) p.lineTo(...point)
    }
    return p
  }
  function paint() {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (photo && canvas.clientHeight && canvas.width) {
      // Leave both the drawing tools and the photo ruler clear of the reference.
      const margin = Math.min(canvas.height * 0.25, (65 * canvas.height) / canvas.clientHeight)
      const scale = Math.min(canvas.width / photo.width, (canvas.height - 2 * margin) / photo.height)
      const w = photo.width * scale,
        h = photo.height * scale
      ctx.drawImage(photo, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    }
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.lineWidth = (2.8 * canvas.width) / canvas.clientWidth
    for (const s of [...strokes, ...(active ? [active] : [])]) {
      const tint = inkColor(s.color)
      const line = path(s)
      if (tint === (dark() ? colors[0] : colors.at(-1))) {
        ctx.save()
        ctx.lineWidth *= 1.6
        ctx.strokeStyle = dark() ? '#b8bddb' : '#676b80'
        ctx.stroke(line)
        ctx.restore()
      }
      ctx.strokeStyle = tint
      ctx.stroke(line)
    }
    changed(strokes.length, inkColor(color), history.length, future.length)
  }
  function set(next) {
    history.push(strokes)
    future = []
    strokes = next
    paint()
  }
  function erase([u, v]) {
    ctx.lineWidth = (22 * canvas.width) / canvas.clientWidth
    const i = strokes.findLastIndex((s) => ctx.isPointInStroke(path(s), u * canvas.width, v * canvas.height))
    if (i >= 0) set(strokes.filter((_, j) => i !== j))
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    if (tool === 'eraser') return erase(pos(e))
    active = { tool, color, uv: [pos(e)] }
  }
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    const point = pos(e)
    if (tool === 'eraser') return erase(point)
    if (!active) return
    if (tool === 'pen') {
      const [u, v] = active.uv.at(-1)
      if (Math.hypot(u - point[0], v - point[1]) > 0.002 && active.uv.length < 1500) active.uv.push(point)
    } else active.uv[1] = point
    paint()
  }
  canvas.onpointerup = (e) => {
    if (!active || !e.isPrimary || !canvas.hasPointerCapture(e.pointerId)) return
    canvas.onpointermove(e)
    const s = active
    active = null
    if (s.uv.length > 1) set([...strokes, s])
    else paint()
  }
  canvas.onpointercancel = () => {
    active = null
    paint()
  }
  new ResizeObserver(() => {
    canvas.width = mesh.width
    canvas.height = mesh.height
    paint()
  }).observe(canvas)
  function capture(text, model) {
    const shot = document.createElement('canvas')
    const scale = Math.min(1, 1400 / Math.max(mesh.width, mesh.height))
    shot.width = Math.round(mesh.width * scale)
    shot.height = Math.round(mesh.height * scale)
    const c = shot.getContext('2d')
    c.fillStyle = getComputedStyle(canvas).getPropertyValue('--paper').trim()
    c.fillRect(0, 0, shot.width, shot.height)
    if (model) c.drawImage(mesh, 0, 0, shot.width, shot.height)
    c.drawImage(canvas, 0, 0, shot.width, shot.height)
    const map = ([x, y]) => [round(x), round(y)]
    return {
      text,
      ...(photo ? { photo: true } : {}),
      image: photo && phone ? shot.toDataURL('image/jpeg', 0.91) : shot.toDataURL(),
      camera: model ? view.project([[0.5, 0.5]]).camera : null,
      strokes: strokes.map(({ uv, color, tool }) => {
        if (tool === 'circle') {
          const [x, y] = uv[0],
            [a, b] = uv[1],
            r = Math.hypot((x - a) * mesh.width, (y - b) * mesh.height) / 2
          uv = Array.from({ length: 33 }, (_, i) => [
            (x + a) / 2 + (Math.cos((i * Math.PI) / 16) * r) / mesh.width,
            (y + b) / 2 + (Math.sin((i * Math.PI) / 16) * r) / mesh.height
          ])
        }
        if (tool === 'rect') {
          const [[x, y], [a, b]] = uv
          uv = [
            [x, y],
            [a, y],
            [a, b],
            [x, b],
            [x, y]
          ]
        }
        const { points, hit, surface } = view.project(uv)
        return {
          tool,
          color: inkColor(color),
          hit,
          ...surface,
          points: points.map(map),
          pixels: uv.map(([u, v]) => map([u * shot.width, v * shot.height]))
        }
      })
    }
  }
  return {
    capture,
    paint,
    async reference(data) {
      photo = null
      if (!data) return
      const image = new Image()
      image.src = data
      await image.decode()
      photo = image
    },
    colors,
    choose: (c) => {
      color = c
      paint()
    },
    tool: (t) => {
      tool = t
    },
    undo() {
      if (history.length) {
        future.push(strokes)
        strokes = history.pop()
        paint()
      }
    },
    redo() {
      if (future.length) {
        history.push(strokes)
        strokes = future.pop()
        paint()
      }
    },
    clear: () => set([]),
    reset(markup) {
      strokes = []
      history = []
      future = []
      color = markup || photo ? colors[1] : undefined
      paint()
    },
    count: () => strokes.length
  }
}
