import { palette, faceColor, patchColors } from './colors.js'
const $ = (s) => document.querySelector(s)
export function colorTool(view, get, save, fail) {
  const panel = $('#paint-panel'),
    body = $('#paint-body'),
    scope = $('#paint-scope'),
    input = $('#paint-value'),
    apply = $('#paint-save')
  let key,
    original = [],
    draft = [],
    target,
    down
  function sync() {
    const face = target?.face
    $('#paint-detail').textContent =
      scope.value === 'face' ? (face ? 'Face ' + target.index : 'Click a face') : 'Click a part'
    input.disabled = scope.value === 'face' && !face
    input.value = faceColor(draft, body.value, face)
    $('#paint-swatches').hidden = input.disabled
    $('#paint-reset').disabled = input.disabled
    apply.disabled = JSON.stringify(original) === JSON.stringify(draft)
  }
  function change(color) {
    if (input.disabled || !key) return
    try {
      draft = patchColors(draft, [{ body: body.value, face: target?.face, color }])
      view.tint(draft)
      sync()
    } catch (e) {
      fail(e.message)
    }
  }
  function close() {
    if (key) view.tint(original)
    key = null
    down = null
    panel.hidden = true
    $('#paint').classList.remove('selected')
    $('#paint').setAttribute('aria-pressed', 'false')
    $('#model').classList.toggle('selected', !view.measure.active())
  }
  $('#paint').onclick = async () => {
    if (key) return close()
    const v = get()
    if (!v) return
    view.measure.close()
    original = draft = v.colors || []
    target = null
    key = v.id
    $('#paint').classList.add('selected')
    $('#paint').setAttribute('aria-pressed', 'true')
    $('#model').classList.remove('selected')
    try {
      await view.preparePaint(v.id, original)
      if (key !== v.id) return
      body.replaceChildren(...v.bodies.filter(view.visible).map((b) => new Option(b.name, b.name)))
      scope.value = 'part'
      panel.hidden = false
      sync()
    } catch (e) {
      close()
      fail('Could not load model colors. ' + e.message)
    }
  }
  const mesh = $('#mesh')
  mesh.addEventListener('pointerdown', (e) => {
    down = key && e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null
  })
  mesh.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) down = null
  })
  mesh.addEventListener('pointerup', (e) => {
    if (!down || !key || panel.hidden) return
    down = null
    const hit = view.surface(e.clientX, e.clientY)
    if (!hit) return
    body.value = hit.body
    target = scope.value === 'face' ? hit : null
    sync()
  })
  for (const color of palette) {
    const b = document.createElement('button')
    b.style.background = color
    b.title = color
    b.setAttribute('aria-label', color)
    b.onclick = () => change(color)
    $('#paint-swatches').append(b)
  }
  body.onchange = scope.onchange = () => {
    target = null
    sync()
  }
  input.oninput = () => change(input.value)
  $('#paint-reset').onclick = () => change(null)
  $('#paint-cancel').onclick = close
  apply.onclick = async () => {
    const removed = original
      .filter((c) => !draft.some((d) => d.body === c.body && d.face === c.face))
      .map((c) => ({ ...c, color: null }))
    apply.disabled = true
    try {
      await save({ action: 'paint', colors: [...removed, ...draft] })
    } finally {
      if (key) sync()
    }
  }
  document.addEventListener('keydown', (e) => {
    if (key && e.key === 'Escape') close()
  })
  return { close, active: () => !!key }
}
