// Points are in image pixels, independent of orientation and display size.
export function measurePhoto(source, addText) {
  const dialog = document.createElement('dialog')
  dialog.id = 'ruler-dialog'
  dialog.setAttribute('aria-labelledby', 'ruler-title')
  dialog.innerHTML = `
    <div class="row"><h2 id="ruler-title">Measure photo</h2><button id="ruler-close">Close</button></div>
    <p>Use a straight-on photo. Keep the ruler and object on the same flat surface. Check estimates before printing.</p>
    <canvas id="ruler-image" aria-label="Tap two reference points and two measurement points"></canvas>
    <div class="row"><label for="known-mm">Reference (mm)</label>
      <input type="number" inputmode="decimal" id="known-mm" min="0" step="any" placeholder="e.g. 100"></div>
    <strong id="ruler-result" aria-live="polite"></strong>
    <div class="row">
      <button id="ruler-reset">Reset</button>
      <button id="ruler-undo">Undo</button>
      <button id="ruler-use" class="solid">Use in chat</button>
    </div>`
  document.body.append(dialog)
  const $ = (s) => dialog.querySelector(s)
  const canvas = $('#ruler-image')
  const ctx = canvas.getContext('2d')
  const photo = new Image()
  const length = $('#known-mm')
  const status = $('#ruler-result')
  const points = []
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  let reading, drag, origin
  function draw() {
    const ratio = canvas.width / canvas.getBoundingClientRect().width
    if (!Number.isFinite(ratio) || !photo.naturalWidth) return
    ctx.drawImage(photo, 0, 0)
    for (let i = 0; i < points.length; i += 2) {
      const a = points[i],
        b = points[i + 1]
      const color = i ? '#ffab45' : '#48edff'
      for (const [width, stroke] of [
        [5, '#151525'],
        [2, color]
      ]) {
        ctx.lineWidth = width * ratio
        ctx.strokeStyle = stroke
        if (b) {
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
        for (const point of b ? [a, b] : [a]) {
          ctx.beginPath()
          ctx.arc(point.x, point.y, 6 * ratio, 0, Math.PI * 2)
          ctx.stroke()
        }
      }
    }
    const mm = length.valueAsNumber
    const [a, b, c, d] = points
    reading = null
    if (!b) status.textContent = a ? 'Tap the other end of the reference.' : 'Tap one end of a known length.'
    else if (distance(a, b) < 15 * ratio)
      status.textContent = 'Reference too short. Drag the ends farther apart.'
    else if (!(mm > 0 && mm <= 1000000)) status.textContent = 'Enter the known length in mm.'
    else if (!d) status.textContent = c ? 'Tap the other end to measure.' : 'Tap the first point to measure.'
    else if (distance(c, d) < 4 * ratio) status.textContent = 'Drag the measurement points farther apart.'
    else {
      reading = Number(((mm * distance(c, d)) / distance(a, b)).toFixed(1))
      status.textContent = reading
        ? '≈ ' + reading + ' mm · Tap again for a new length'
        : 'Below 0.1 mm · Check the scale.'
    }
    $('#ruler-use').disabled = !reading
    $('#ruler-undo').disabled = !points.length
  }
  function point(e) {
    const r = canvas.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * canvas.width,
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * canvas.height
    }
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button || !photo.naturalWidth) return
    const p = point(e)
    length.blur()
    const radius = (12 * canvas.width) / canvas.getBoundingClientRect().width
    drag = points.findLastIndex((v) => distance(p, v) < radius)
    // A tap can reuse a reference endpoint. A drag adjusts it instead.
    origin = drag >= 0 ? p : null
    if (drag < 0) {
      if (points.length === 4) points.length = 2
      points.push(p)
      drag = points.length - 1
    }
    canvas.setPointerCapture(e.pointerId)
    draw()
  }
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    const p = point(e)
    if (origin && distance(origin, p) < (3 * canvas.width) / canvas.getBoundingClientRect().width) return
    origin = null
    points[drag] = p
    draw()
  }
  canvas.onpointerup = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId) || !origin || drag > 1 || points.length < 2) return
    if (points.length === 4) points.length = 2
    points.push(points[drag])
    draw()
  }
  length.oninput = draw
  $('#ruler-reset').onclick = () => {
    points.length = 0
    length.value = ''
    draw()
  }
  $('#ruler-undo').onclick = () => {
    points.pop()
    draw()
  }
  $('#ruler-use').onclick = () => {
    if (!reading) return
    dialog.close()
    addText('Photo estimate ≈ ' + reading + ' mm')
  }
  $('#ruler-close').onclick = () => dialog.close()
  const observer = new ResizeObserver(draw)
  dialog.onclose = () => {
    observer.disconnect()
    dialog.remove()
  }
  photo.onload = () => {
    if (!dialog.open) return
    canvas.width = photo.naturalWidth
    canvas.height = photo.naturalHeight
    observer.observe(canvas)
    draw()
  }
  $('#ruler-use').disabled = $('#ruler-undo').disabled = true
  dialog.showModal()
  photo.src = source
}
