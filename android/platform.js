import kernelURL from 'replicad-opencascadejs/wasm?url'
import { clampingSquare, example } from '../src/design.js'
import { validate } from './design.js'
import { phonePlan as plan } from './plan.js'
import { discuss } from '../src/discuss.js'
import { exportName } from '../src/revisions.js'
import { patchColors } from '../src/colors.js'
import { makeExchange, parseReply, syncExchange, receive, showError } from './exchange.js'
import { apps, selectedApp, ask, connect, connections, flashVision } from './agent.js'
import { projectChoices, unpack } from './imports.js'
import './phone.css'

const uuid = () => crypto.randomUUID()
let worker,
  loaded,
  db,
  project,
  projects = [],
  mode = selectedApp(localStorage.getItem('phone-mode')) ? localStorage.getItem('phone-mode') : 'local'
const calls = new Map()
function stop() {
  worker?.terminate()
  worker = loaded = null
  for (const { fail } of calls.values()) fail(Error('Model interrupted. Try a simpler part.'))
  calls.clear()
}
async function run(action, args) {
  let bytes
  if (!worker) {
    const response = await fetch(kernelURL)
    if (!response.ok) throw Error('Missing geometry engine.')
    bytes = await response.arrayBuffer()
    worker = new Worker(new URL('./cad.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data: { id, error, result } }) => {
      const job = calls.get(id)
      if (!job) return
      calls.delete(id)
      if (error) job.fail(Error(error))
      else job.done(result)
    }
    worker.onerror = stop
  }
  return new Promise((resolve, reject) => {
    const id = uuid()
    const timeout = setTimeout(stop, 45000)
    calls.set(id, {
      done: (v) => {
        clearTimeout(timeout)
        resolve(v)
      },
      fail: (e) => {
        clearTimeout(timeout)
        reject(e)
      }
    })
    worker.postMessage({ id, action, args, bytes }, bytes ? [bytes] : [])
  })
}
async function prepare(v, owner = project) {
  if (loaded === v.id) return
  loaded = null
  if (owner.source) {
    const { body, design } = await run('import', { source: owner.source, design: v.design })
    v.bodies = [body]
    v.design = design
  } else v.bodies = [await run('model', v.design)]
  loaded = v.id
}
const result = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
const active = (p) => p.versions.find((v) => v.id === p.current)
const fresh = (name) => ({ id: uuid(), name, current: null, messages: [], versions: [] })
async function restore(key) {
  const saved = await result(db.transaction('projects').objectStore('projects').get(key))
  if (!saved) throw Error('This project is no longer on the phone.')
  return saved
}
async function commit(next) {
  const index = [{ id: next.id, name: next.name }, ...projects.filter((p) => p.id !== next.id)]
  next.token = uuid()
  const tx = db.transaction('projects', 'readwrite')
  const store = tx.objectStore('projects')
  store.put(next, next.id)
  store.put(index, 'index')
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(Error('Unable to save. Check your phone storage.'))
  })
  project = next
  projects = index
}
async function revise(next, design, message, colors = []) {
  const v = {
    id: uuid(),
    parent: next.current,
    design: next.source && !design ? null : validate(design),
    colors
  }
  await prepare(v, next)
  next.versions.push(v)
  next.current = v.id
  next.messages.push({ role: 'agent', version: v.id, message })
}
async function open() {
  const req = indexedDB.open('napkincraft', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('projects')
  db = await result(req)
  projects = (await result(db.transaction('projects').objectStore('projects').get('index'))) || []
  if (projects.length) project = await restore(projects[0].id)
  else {
    const p = fresh('Workbench tray')
    await revise(
      p,
      example,
      'Try dragging to rotate and pinching to zoom. Mark a spot on the tray or start a new sketch.'
    )
    await commit(p)
  }
}
async function send(next, req, imported) {
  const prev = active(next)
  const reply =
    imported ??
    (mode === 'ai:phone'
      ? await ask(next, prev?.design, req)
      : req.intent === 'chat'
        ? { message: discuss(prev, req).replaceAll('connect an MCP agent', 'connect your AI') }
        : plan(prev?.design, req))
  next.messages.push({
    role: 'user',
    mode,
    key: uuid(),
    intent: req.intent,
    message: req.text,
    strokesCount: req.strokes.length,
    image: req.strokes.length || req.photo ? req.image : undefined,
    photoSent: !!req.sharePhoto
  })
  if (reply.design || (reply.color && prev)) {
    const design = reply.design || prev.design
    const colors = reply.color
      ? [{ body: 'Part', color: reply.color }]
      : (prev?.colors || []).filter((c) => !c.face || design === prev.design)
    await revise(next, design, reply.message, colors)
  } else next.messages.push({ role: 'agent', message: reply.message, choices: reply.choices })
  if (imported) next.messages.at(-1).assistant = next.exchange.app.label
  else if (mode === 'ai:phone') next.messages.at(-1).assistant = connections()[0]?.label
}
async function update(body) {
  if (!project) await open()
  if (!body) return
  if (body.token !== project.token) throw Error('The project changed. Reopen it before editing.')
  if (project.exchange && !['receive', 'cancel-share'].includes(body.action))
    throw Error('Finish the open request first.')
  if (body.action === 'mode') {
    localStorage.setItem('phone-mode', selectedApp(body.mode) ? body.mode : 'local')
    mode = body.mode
    return
  }
  let next = structuredClone(project)
  const prev = active(next)
  switch (body.action) {
    case 'import': {
      const file = unpack(body.file)
      next = fresh(file.title)
      if (file.photo) {
        next.photo = file.photo
        next.messages.push({
          role: 'agent',
          message:
            'Trace the outline and give one real measurement, like “80 mm wide, 6 mm thick”. To include the picture, check the photo box for DeepSeek Flash, Gemini or Claude. Otherwise it stays on your phone.'
        })
      } else if (file.source) {
        next.source = file.source
        await revise(
          next,
          null,
          'Opened a working copy. V1 keeps the imported shape. Mark a face with a circle and specify a hole diameter. The base dimensions are fixed.' +
            (file.source.format === 'stl' ? ' STL uses millimeters.' : '')
        )
      } else await revise(next, file.design, 'Opened your editable Napkincraft design.', file.colors)
      break
    }
    case 'new':
      next = fresh(body.name.trim() || 'Sketch')
      break
    case 'rename':
      next.name = body.name.trim() || 'Sketch'
      break
    case 'switch':
      next = await restore(body.key)
      break
    case 'mug': {
      next = fresh('Upright mug')
      const sample = plan(null, { text: 'sample mug' })
      await revise(next, sample.design, sample.message, [{ body: 'Part', color: sample.color }])
      break
    }
    case 'square':
      next = fresh('Glue-up jig')
      await revise(next, clampingSquare, 'A 120 mm glue-up square with 16 mm rails. Try “20 mm thick”.')
      break
    case 'restore': {
      const index = next.versions.findIndex((v) => v.id === body.key)
      if (index < 0 && !(next.photo && body.key === null)) throw Error('Choose a saved version.')
      next.current = body.key
      if (index >= 0)
        next.messages.push({
          role: 'agent',
          version: body.key,
          message: 'Restored version ' + (index + 1) + '.'
        })
      break
    }
    case 'paint':
      await revise(
        next,
        prev.design,
        'Saved the color on this version.',
        patchColors(prev.colors, body.colors)
      )
      break
    case 'send':
      if (selectedApp(mode)) next.exchange = makeExchange(next, prev?.design, body.request, mode)
      else await send(next, body.request)
      break
    case 'receive':
      await send(next, next.exchange.request, parseReply(next.exchange, body.text))
      delete next.exchange
      break
    case 'cancel-share':
      delete next.exchange
      break
    default:
      throw Error('This action needs the desktop edition.')
  }
  if (next.current) await prepare(active(next), next)
  await commit(next)
}
export async function request(url, opts) {
  const body = opts?.body ? JSON.parse(opts.body) : null
  const json = (value) => ({ ok: true, json: async () => value })
  if (url === '/api') {
    try {
      await update(body)
    } catch (e) {
      throw Error(
        e.message.replaceAll('switch to MCP', 'connect your AI').replaceAll('Use MCP', 'Use an AI connection')
      )
    }
    return json({ ...project, projects, mode, connections: [...apps, ...connections()] })
  }
  const v = active(project)
  if (!v || (url === '/measure' ? body.key : url.split('/')[2]) !== v.id) throw Error('Revision changed.')
  await prepare(v)
  if (url === '/measure') return json(await run('measure', body.groups))
  if (url.startsWith('/topology/')) return json(await run('topology'))
  if (url.endsWith('/stl')) {
    const blob = await run('stl')
    return { ok: true, arrayBuffer: () => blob.arrayBuffer() }
  }
  throw Error('Unknown model format.')
}
async function save(state, type, fail) {
  try {
    const v = active(state)
    await prepare(v)
    const blob =
      type === 'json'
        ? new Blob([JSON.stringify({ design: v.design, colors: v.colors }, null, 2)])
        : await run(type)
    const reader = new FileReader()
    reader.onload = () => window.Nap.save(exportName(state) + '.' + type, reader.result.split(',')[1])
    reader.onerror = () => fail('Unable to read the export.')
    reader.readAsDataURL(blob)
  } catch (e) {
    fail(e.message)
  }
}
// Pin the drawing's coordinate system while the keyboard or chat resizes the pad.
// CSS scales the model and ink together. Camera projection and sketch pixels stay intact.
const $ = (s) => document.querySelector(s)
let locked
function scaleStage() {
  if (!locked) return
  const main = $('main'),
    stage = $('#stage')
  const scale = Math.min(main.clientWidth / locked.w, main.clientHeight / locked.h)
  stage.style.transform = 'translate(-50%,-50%) scale(' + scale + ')'
}
function keepScale(count) {
  const stage = $('#stage')
  if (count && !locked && stage.clientWidth && stage.clientHeight) {
    locked = { w: stage.clientWidth, h: stage.clientHeight }
    Object.assign(stage.style, { width: locked.w + 'px', height: locked.h + 'px', left: '50%', top: '50%' })
    scaleStage()
  } else if (!count && locked) {
    locked = null
    for (const k of ['width', 'height', 'left', 'top', 'transform']) stage.style[k] = ''
  }
}
function showPad() {
  document.body.classList.remove('conversation')
  $('#expand-chat').setAttribute('aria-expanded', 'false')
}
// Android can recreate the app while the camera is open. Consume the
// pending result only once the saved project has finished loading.
function listenForFiles(update) {
  window.receiveNapkinFile = () => {
    if (!project || project.exchange) return
    const file = window.Nap?.takeImport?.()
    if (file) {
      $('#dialog[open]:has(#pick-file)')?.close()
      update({ action: 'import', file: JSON.parse(file) })
    }
  }
  window.receiveNapkinFile()
}
function setup() {
  document.body.classList.add('phone')
  new ResizeObserver(scaleStage).observe($('main'))
  const landscape = matchMedia('(orientation:landscape) and (min-width:610px)')
  landscape.addEventListener('change', showPad)
  $('#new').setAttribute('aria-label', 'New project')
  $('#new').lastChild.textContent = 'New'
  $('#loading').textContent = 'Opening your workbench…'
  const expand = document.createElement('button')
  expand.id = 'expand-chat'
  expand.textContent = '⌃'
  expand.setAttribute('aria-label', 'Expand or collapse design chat')
  expand.setAttribute('aria-expanded', 'false')
  $('#chathead').prepend(expand)
  $('#chathead').onclick = (e) => {
    if (e.target.closest('#mode')) return
    const full = document.body.classList.toggle('conversation')
    expand.setAttribute('aria-expanded', String(full))
    $('#thread').scrollTop = $('#thread').scrollHeight
  }
  window.receiveNapkinReply = receive
  window.backToPad = () => {
    if ($('#exchange[open]')) {
      $('#stop-share').click()
      return true
    }
    const dialog = $('dialog[open]')
    if ($('#ruler-dialog.expanded')) $('#ruler-full').click()
    else if (dialog) dialog.close()
    else if (!$('#menu').hidden) $('#menu').hidden = true
    else if (document.body.classList.contains('conversation')) showPad()
    else if (!$('#pick-mode').hidden) $('#end-measure').click()
    else if (!$('#paint-panel').hidden) $('#paint-cancel').click()
    else if ($('main').classList.contains('drawing') && !$('#view').hidden) $('#view').click()
    else return false
    return true
  }
}
function syncPhoto(state) {
  $('#photo-option')?.remove()
  if (!state.photo || state.mode !== 'ai:phone') return
  const connection = connections()[0]
  if (!connection) return
  const row = document.createElement('label')
  row.id = 'photo-option'
  if (connection.label === 'DeepSeek' && flashVision(connection.model)) {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.id = 'send-photo'
    const preview = document.createElement('img')
    preview.alt = ''
    preview.src = state.photo
    row.append(
      box,
      preview,
      state.current ? 'Send original photo to DeepSeek' : 'Send photo and any marks to DeepSeek'
    )
  } else {
    row.textContent =
      connection.label === 'DeepSeek'
        ? 'Photo stays local. Use deepseek-flash to attach it.'
        : 'Photo stays local. Only text and marks are shared.'
  }
  $('#box').before(row)
}

function takePhotoConsent() {
  const box = $('#send-photo')
  if (!box?.checked) return false
  box.checked = false
  return true
}

function wait(active) {
  if (!active) $('#loading').textContent = 'Building your model…'
  for (const element of document.querySelectorAll('header,main,#mode,#exchange')) element.inert = active
}
export const phone = {
  projectChoices,
  listenForFiles,
  syncPhoto,
  takePhotoConsent,
  syncExchange,
  showError,
  selectedApp,
  wait,
  keepScale,
  setup,
  showPad,
  connect,
  exports: (state, fail) =>
    [
      ['STEP · CAD', 'step'],
      ['STL · 3D print', 'stl'],
      ...(state.source ? [] : [['Design · JSON', 'json']])
    ].map(([label, type]) => [label, () => save(state, type, fail), 'Download'])
}
