import { request } from './platform.js'
import { Vector3 } from 'three'
import { selectable, boardGaps } from './picking.js'

const $ = (s) => document.querySelector(s)
const number = (x) => Number(x.toFixed(3)).toString()
const mm = (x) => number(x) + ' mm'
const label = { face: 'Face', edge: 'Edge', vertex: 'Point' }
const name = (item) => (item.free ? 'Surface point' : label[item.type])
function selection({ type, body, index, point }) {
  return { type, body, index, point }
}
function describe(item) {
  return (
    item.body +
    ' ' +
    name(item).toLowerCase() +
    (item.point ? ' (' + item.point.map(number).join(', ') + ')' : ' #' + item.index)
  )
}
function single(info) {
  if (info.diameter != null) return 'Diameter ' + mm(info.diameter)
  if (info.position) return 'Point (' + info.position.map(number).join(', ') + ') mm'
  if (info.length_mm != null) return 'Length ' + mm(info.length_mm)
  if (info.area_mm2 != null) return 'Area ' + number(info.area_mm2) + ' mm²'
  return label[info.type]
}
export function ruler(canvas, camera, addText, visible) {
  const overlay = $('#dimensions'),
    ctx = overlay.getContext('2d')
  const panel = $('#readout'),
    status = $('#distance'),
    prompt = $('#pick-hint'),
    use = $('#use-distance')
  let data,
    key,
    mode = 'auto',
    groups = [],
    hover,
    results = [],
    serial = 0,
    down,
    summary = '',
    frame
  function paint() {
    if (!key) return
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      ratio = Math.min(2, window.devicePixelRatio)
    if (overlay.width !== Math.round(w * ratio) || overlay.height !== Math.round(h * ratio)) {
      overlay.width = Math.round(w * ratio)
      overlay.height = Math.round(h * ratio)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const dark = document.documentElement.dataset.theme === 'dark'
    const first = dark ? '#51ceff' : '#006ca8'
    const second = dark ? '#ffab68' : '#cf4d12'
    const outline = dark ? '#161824' : 'white'
    const projected = new Vector3()
    function xy(p) {
      projected.fromArray(p).project(camera)
      return [((1 + projected.x) * w) / 2, ((1 - projected.y) * h) / 2]
    }
    function dot(p, color, r = 5) {
      ctx.beginPath()
      ctx.arc(...xy(p), r, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.strokeStyle = outline
      ctx.lineWidth = 2
      ctx.stroke()
    }
    function mark(item, color) {
      if (item.type === 'face') {
        ctx.beginPath()
        for (const [a, b, c] of item.triangles) {
          ctx.moveTo(...xy(item.points[a]))
          ctx.lineTo(...xy(item.points[b]))
          ctx.lineTo(...xy(item.points[c]))
          ctx.closePath()
        }
        ctx.fillStyle = color + '68'
        ctx.fill()
      } else if (item.type === 'edge') {
        ctx.beginPath()
        for (const p of item.path) ctx.lineTo(...xy(p))
        ctx.lineWidth = 5
        ctx.strokeStyle = color
        ctx.stroke()
      }
      if (item.anchor || item.point) dot(item.anchor || item.point, color)
    }
    groups.forEach((g) => g.forEach((item, i) => mark(item, i ? second : first)))
    if (hover) mark(hover, dark ? '#5ae4c8' : '#008775')
    for (const r of results) {
      if (!r.from || !r.to) continue
      const [x, y] = xy(r.from),
        [a, b] = xy(r.to)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(a, b)
      ctx.lineWidth = 4
      ctx.strokeStyle = outline
      ctx.stroke()
      ctx.lineWidth = 2
      ctx.strokeStyle = dark ? '#eef0ff' : '#23223b'
      ctx.stroke()
      dot(r.from, first)
      dot(r.to, second)
      const text = (groups.some((g) => g.some((s) => s.free)) ? '≈ ' : '') + mm(r.distance_mm)
      ctx.font = 'bold 14px DM, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const half = ctx.measureText(text).width / 2 + 10
      const vertical = Math.abs(b - y) > Math.abs(a - x)
      const cx = Math.max(half + 6, Math.min(w - half - 6, (x + a) / 2 + (vertical ? half + 9 : 0))),
        cy = Math.max(17, Math.min(h - 17, (y + b) / 2 - (vertical ? 0 : 23)))
      ctx.beginPath()
      ctx.roundRect(cx - half, cy - 14, 2 * half, 28, 8)
      ctx.fillStyle = dark ? '#ebebff' : '#22213c'
      ctx.fill()
      ctx.fillStyle = dark ? '#161824' : 'white'
      ctx.fillText(text, cx, cy)
    }
  }
  function reset() {
    serial++
    groups = []
    results = []
    hover = null
    summary = ''
    use.hidden = true
    $('#clear-distance').disabled = true
    status.textContent = 'Select a face, edge or point'
    prompt.textContent = 'Drag to rotate · Pick two items to measure the gap'
    paint()
  }
  function close() {
    key = null
    reset()
    data?.dispose()
    data = null
    down = null
    panel.hidden = overlay.hidden = $('#pick-mode').hidden = true
    $('main').classList.remove('measuring')
    $('#measure').classList.remove('selected')
    $('#measure').setAttribute('aria-pressed', 'false')
    $('#model').classList.add('selected')
  }
  function setMode(value) {
    mode = value
    for (const b of document.querySelectorAll('[data-pick]')) {
      b.classList.toggle('selected', value === b.dataset.pick)
      b.setAttribute('aria-pressed', String(value === b.dataset.pick))
    }
    hover = null
    paint()
    if (!groups.length)
      status.textContent = {
        auto: 'Select a face, edge or point',
        face: 'Select a face',
        edge: 'Select a line or curved edge',
        vertex: 'Pick a surface point or snap to a corner'
      }[value]
  }
  async function open(id, gaps = false) {
    if (!id) return
    close()
    key = id
    panel.hidden = overlay.hidden = $('#pick-mode').hidden = false
    $('main').classList.add('measuring')
    $('#measure').classList.add('selected')
    $('#measure').setAttribute('aria-pressed', 'true')
    $('#model').classList.remove('selected')
    setMode('auto')
    status.textContent = 'Loading model geometry…'
    const generation = serial
    try {
      const response = await request('/topology/' + key)
      if (!response.ok) throw Error()
      const bodies = await response.json()
      if (generation !== serial) return
      data = selectable(bodies.filter(visible))
      reset()
      if (gaps) {
        groups = boardGaps(data.faces)
        read()
      }
    } catch {
      if (key === id) status.textContent = 'Couldn’t load geometry. Reopen Measure to retry.'
    }
  }
  async function read() {
    const generation = ++serial
    hover = null
    results = []
    use.hidden = true
    summary = ''
    $('#clear-distance').disabled = false
    status.textContent = 'Measuring…'
    paint()
    try {
      const res = await request('/measure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, groups: groups.map((g) => g.map(selection)) })
      })
      if (!res.ok) throw Error()
      const values = await res.json()
      if (generation !== serial) return
      results = values
      const g = groups[0],
        r = results[0]
      if (groups.length === 2) {
        summary = 'Board gaps · X ' + mm(r.distance_mm) + ' · Y ' + mm(results[1].distance_mm)
        status.textContent = summary
      } else if (g.length === 1) {
        status.textContent = single(r.items[0]) + ' · Pick another item'
        summary = describe(g[0]) + ' — ' + single(r.items[0])
      } else {
        const size = (g.some((item) => item.free) ? '≈ ' : '') + mm(r.distance_mm)
        status.textContent = name(g[0]) + ' to ' + name(g[1]).toLowerCase() + ' · ' + size
        summary = 'Shortest gap from ' + describe(g[0]) + ' to ' + describe(g[1]) + ' is ' + size
      }
      if (groups.length === 1 && r.from && r.to)
        summary +=
          ' between (' + r.from.map(number).join(', ') + ') and (' + r.to.map(number).join(', ') + ') mm'
      use.hidden = false
      prompt.textContent =
        g.length > 1 ? 'Shortest distance · Pick again to start over' : 'Rotate to reach the other side'
      paint()
    } catch {
      if (generation === serial) status.textContent = 'Couldn’t measure that selection. Clear and try again.'
    }
  }
  function pick(e) {
    if (!data) return
    const rect = canvas.getBoundingClientRect()
    return data.pick(
      e.clientX - rect.left,
      e.clientY - rect.top,
      camera,
      rect.width,
      rect.height,
      mode,
      e.pointerType === 'touch' ? 13 : 7
    )
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!data) return
    down = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null
    cancelAnimationFrame(frame)
    hover = null
    paint()
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!data) return
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) down = null
    if (e.buttons || e.pointerType === 'touch') return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (!data || down) return
      hover = pick(e)
      prompt.textContent = hover ? name(hover) + ' · ' + hover.body : 'Drag to rotate · Scroll to zoom'
      paint()
    })
  })
  canvas.addEventListener('pointerleave', () => {
    cancelAnimationFrame(frame)
    hover = null
    paint()
  })
  canvas.addEventListener('pointercancel', () => {
    down = null
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!data || !down) return
    down = null
    const item = pick(e)
    if (!item) {
      prompt.textContent = 'Move closer to the model or change selection mode'
      return
    }
    if (groups[0]?.length === 1) {
      const first = groups[0][0]
      if (
        first.type === item.type &&
        first.body === item.body &&
        first.index === item.index &&
        (!first.point || first.point.every((n, k) => Math.abs(n - item.point[k]) < 1e-6))
      ) {
        prompt.textContent = 'That’s the same item. Pick a different one.'
        return
      }
      groups[0].push(item)
    } else groups = [[item]]
    read()
  })
  $('#clear-distance').onclick = reset
  $('#end-measure').onclick = close
  for (const b of document.querySelectorAll('[data-pick]')) b.onclick = () => setMode(b.dataset.pick)
  use.onclick = () => {
    if (summary) addText(summary)
  }
  document.addEventListener('keydown', (e) => {
    if (key && e.key === 'Escape' && !$('dialog').open && !e.target.matches('textarea,input')) close()
  })
  return { open, close, paint, active: () => !!key }
}
