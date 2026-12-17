// Positions and distances stay in original image pixels. Only the viewport
// changes during a pinch, rotation or keyboard resize.
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (n, max) => Math.max(0, Math.min(max, n))

export function measurePhoto(source, addText) {
  const dialog = document.createElement('dialog')
  dialog.id = 'ruler-dialog'
  dialog.setAttribute('aria-labelledby', 'ruler-title')
  dialog.innerHTML = `
    <div class="ruler-heading"><h2 id="ruler-title">Measure photo</h2><button id="ruler-close">Close</button></div>
    <div id="ruler-stage">
      <img id="ruler-image" draggable="false" alt="Tap two reference points and two measurement points">
      <canvas aria-hidden="true"></canvas>
    </div>
    <div class="ruler-bar">
      <button id="ruler-full" aria-pressed="false">Full screen</button>
      <button id="ruler-minus" aria-label="Zoom out">−</button>
      <button id="ruler-fit" aria-label="Fit photo">Fit</button>
      <button id="ruler-plus" aria-label="Zoom in">+</button>
      <button id="ruler-lock" disabled>Lock point</button>
    </div>
    <div id="ruler-controls">
      <div class="ruler-reference">
        <label for="known-mm">Reference (mm)</label>
        <input type="number" inputmode="decimal" id="known-mm" min="0" step="any" placeholder="e.g. 100">
        <span>Use a straight-on photo with both lengths on the same flat surface. Verify estimates before printing.</span>
      </div>
      <div class="ruler-actions">
        <button id="ruler-reset">Reset</button>
        <button id="ruler-undo">Undo</button>
        <button id="ruler-reuse" hidden>Use point</button>
        <button id="ruler-again" hidden>Again</button>
        <button id="ruler-use" class="solid">Use in chat</button>
      </div>
    </div>
    <strong id="ruler-result" aria-live="polite"></strong>`
  document.body.append(dialog)
  const $ = (s) => dialog.querySelector(s)
  const stage = $('#ruler-stage')
  const canvas = $('#ruler-stage canvas')
  const ctx = canvas.getContext('2d')
  const photo = $('#ruler-image')
  const length = $('#known-mm')
  const status = $('#ruler-result')
  const lock = $('#ruler-lock')
  const full = $('#ruler-full')
  const points = []
  let selected = -1,
    unlocked = false,
    reading
  let zoom = 1,
    scale = 1,
    left = 0,
    top = 0

  function draw() {
    if (!photo.naturalWidth) return
    const unit = 1 / scale
    // Keep the crosshairs sharp even when a small photo is zoomed in.
    const dpi = Math.min(devicePixelRatio, 2)
    ctx.resetTransform()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.setTransform(scale * dpi, 0, 0, scale * dpi, left * dpi, top * dpi)
    for (let i = 0; i < points.length; i += 2) {
      const a = points[i],
        b = points[i + 1]
      const color = i ? '#ffab45' : '#48edff'
      if (b) {
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        for (const [width, stroke] of [
          [5, '#151525'],
          [2, color]
        ]) {
          ctx.lineWidth = width * unit
          ctx.strokeStyle = stroke
          ctx.stroke()
        }
      }
      for (const point of b ? [a, b] : [a]) {
        const active = point === points[selected]
        ctx.beginPath()
        ctx.arc(point.x, point.y, (active ? 10 : 7) * unit, 0, Math.PI * 2)
        ctx.strokeStyle = '#151525'
        ctx.lineWidth = 5 * unit
        ctx.stroke()
        ctx.strokeStyle = active && unlocked ? '#fff' : color
        ctx.lineWidth = 2.5 * unit
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(point.x, point.y, 2 * unit, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.lineWidth = unit
        ctx.stroke()
        ctx.fill()
      }
    }
    const mm = length.valueAsNumber
    const [a, b, c, d] = points
    reading = null
    if (!b)
      status.textContent = a
        ? 'Tap the other end of the reference.'
        : 'Tap one end of a known length. Points lock automatically.'
    else if (distance(a, b) < 4) status.textContent = 'Reference too short. Undo or unlock a point.'
    else if (!(mm > 0 && mm <= 1000000))
      status.textContent = dialog.classList.contains('expanded')
        ? 'Exit full screen to enter the known length in mm.'
        : 'Enter the known length in mm.'
    else if (!d) status.textContent = c ? 'Tap the other end to measure.' : 'Tap the first point to measure.'
    else if (distance(c, d) < 1) status.textContent = 'Undo or unlock a point to separate the ends.'
    else {
      reading = Number(((mm * distance(c, d)) / distance(a, b)).toFixed(1))
      status.textContent = reading
        ? '≈ ' + reading + ' mm · Tap a point to select it.'
        : 'Below 0.1 mm · Check the scale.'
    }
    if (unlocked) status.textContent = 'Drag the selected point, then tap Lock point.'
    lock.disabled = selected < 0
    lock.textContent = unlocked || selected < 0 ? 'Lock point' : 'Unlock point'
    lock.classList.toggle('selected', unlocked)
    $('#ruler-use').disabled = !reading || unlocked
    $('#ruler-undo').disabled = !points.length
    $('#ruler-again').hidden = !d
    $('#ruler-reuse').hidden = !b || !!d || unlocked || selected > 1
  }
  function layout(factor = zoom, anchor, target = anchor) {
    if (!photo.naturalWidth || !stage.clientWidth || !stage.clientHeight) return
    const w = stage.clientWidth,
      h = stage.clientHeight
    const dpi = Math.min(devicePixelRatio, 2)
    if (canvas.width !== Math.round(w * dpi)) canvas.width = Math.round(w * dpi)
    if (canvas.height !== Math.round(h * dpi)) canvas.height = Math.round(h * dpi)
    const fit = Math.min(w / photo.naturalWidth, h / photo.naturalHeight)
    zoom = Math.max(1, Math.min(12, factor))
    const next = fit * zoom
    const place = (pos, size, span) =>
      size <= span ? (span - size) / 2 : Math.max(span - size, Math.min(0, pos))
    left = place(
      anchor ? target.x - ((anchor.x - left) * next) / scale : (w - photo.naturalWidth * next) / 2,
      photo.naturalWidth * next,
      w
    )
    top = place(
      anchor ? target.y - ((anchor.y - top) * next) / scale : (h - photo.naturalHeight * next) / 2,
      photo.naturalHeight * next,
      h
    )
    scale = next
    Object.assign(photo.style, {
      left: left + 'px',
      top: top + 'px',
      width: photo.naturalWidth * scale + 'px',
      height: photo.naturalHeight * scale + 'px'
    })
    $('#ruler-minus').disabled = zoom <= 1
    $('#ruler-plus').disabled = zoom >= 12
    draw()
  }
  function toggleFull() {
    const expanded = dialog.classList.toggle('expanded')
    full.textContent = expanded ? 'Exit full screen' : 'Full screen'
    full.setAttribute('aria-pressed', String(expanded))
    length.blur()
  }
  full.onclick = toggleFull
  dialog.oncancel = (e) => {
    if (dialog.classList.contains('expanded')) {
      e.preventDefault()
      toggleFull()
    }
  }
  const center = () => ({ x: stage.clientWidth / 2, y: stage.clientHeight / 2 })
  $('#ruler-fit').onclick = () => layout(1)
  $('#ruler-minus').onclick = () => layout(zoom / 1.5, center())
  $('#ruler-plus').onclick = () => layout(zoom * 1.5, center())
  function local(e) {
    const r = stage.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function pixel(p) {
    return {
      x: clamp((p.x - left) / scale, photo.naturalWidth),
      y: clamp((p.y - top) / scale, photo.naturalHeight)
    }
  }
  stage.onwheel = (e) => {
    e.preventDefault()
    layout(zoom * Math.exp(-e.deltaY * 0.002), local(e))
  }
  // Delay placement until release so a pinch or pan never leaves a stray point.
  const fingers = new Map()
  let tap, moving
  stage.onpointerdown = (e) => {
    if (e.button || !photo.naturalWidth) return
    stage.setPointerCapture(e.pointerId)
    const p = local(e)
    fingers.set(e.pointerId, p)
    if (fingers.size > 1) {
      tap = moving = null
      return
    }
    const at = pixel(p)
    let hit = -1,
      best = 15 / scale
    points.forEach((v, i) => {
      const delta = distance(at, v)
      if (delta <= best) {
        best = delta
        hit = i
      }
    })
    tap = e.target === photo ? { p, at, hit } : null
    moving = unlocked && tap && hit === selected
  }
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  stage.onpointermove = (e) => {
    const old = fingers.get(e.pointerId)
    if (!old) return
    const p = local(e)
    fingers.set(e.pointerId, p)
    if (fingers.size > 1) {
      const other = [...fingers.values()].find((v) => v !== p)
      const ratio = distance(p, other) / Math.max(1, distance(old, other))
      layout(zoom * ratio, midpoint(old, other), midpoint(p, other))
    } else if (moving) {
      points[selected] = pixel(p)
      draw()
    } else {
      if (tap && distance(tap.p, p) < 6) return
      layout(zoom, tap?.p ?? old, p)
      tap = null
    }
  }
  stage.onpointercancel = (e) => {
    fingers.delete(e.pointerId)
    tap = moving = null
  }
  stage.onpointerup = (e) => {
    if (!fingers.delete(e.pointerId) || !tap) return
    const { hit, at } = tap
    tap = null
    length.blur()
    if (moving || unlocked) return
    if (hit >= 0) selected = hit
    else if (points.length < 4) {
      points.push(at)
      selected = points.length - 1
    }
    draw()
  }
  lock.onclick = () => {
    unlocked = !unlocked
    draw()
  }
  length.oninput = draw
  function truncate(count) {
    points.length = count
    selected = count - 1
    unlocked = false
    draw()
  }
  $('#ruler-reset').onclick = () => {
    length.value = ''
    truncate(0)
    layout(1)
  }
  $('#ruler-undo').onclick = () => truncate(points.length - 1)
  $('#ruler-again').onclick = () => truncate(2)
  $('#ruler-reuse').onclick = () => {
    points.push({ ...points[selected] })
    selected = points.length - 1
    draw()
  }
  $('#ruler-use').onclick = () => {
    if (!reading || unlocked) return
    dialog.close()
    addText('Photo estimate ≈ ' + reading + ' mm')
  }
  $('#ruler-close').onclick = () => dialog.close()
  const observer = new ResizeObserver(() => layout())
  dialog.onclose = () => {
    observer.disconnect()
    dialog.remove()
  }
  photo.onload = () => {
    if (!dialog.open) return
    observer.observe(stage)
    layout()
  }
  $('#ruler-use').disabled = $('#ruler-undo').disabled = true
  dialog.showModal()
  photo.src = source
}
