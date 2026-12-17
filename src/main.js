import credits from '../CREDITS.txt?raw'
import { version } from '../package.json'
import * as desktop from './desktop.js'
import { request, phone } from './platform.js'
import { colorTool } from './paint.js'
import { round, clampingSquare } from './design.js'
import { openConnections } from './connections.js'
import './style.css'
import {
  createElement,
  Palette,
  Ruler,
  X,
  ChevronDown,
  Plus,
  Download,
  History,
  Layers,
  Eye,
  EyeOff,
  Pencil,
  Minus,
  Square,
  Circle,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Box,
  PencilLine,
  Scan,
  View,
  ArrowUp,
  MessagesSquare,
  Mouse,
  Check,
  Plug,
  Moon,
  Sun,
  Monitor,
  FolderOpen,
  ImagePlus,
  ArrowLeft
} from 'lucide'
import { viewport } from './view.js'
import { previous, exportName } from './revisions.js'
import { measurePhoto } from './photo-ruler.js'
import { pad } from './pad.js'
const $ = (s) => document.querySelector(s)
const all = (s) => [...document.querySelectorAll(s)]
const icons = {
  Palette,
  Ruler,
  X,
  ChevronDown,
  Plus,
  Download,
  History,
  Layers,
  Eye,
  EyeOff,
  Pencil,
  Minus,
  Square,
  Circle,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Box,
  PencilLine,
  Scan,
  View,
  ArrowUp,
  MessagesSquare,
  Mouse,
  Check,
  Plug,
  Moon,
  Sun,
  Monitor,
  FolderOpen,
  ImagePlus,
  ArrowLeft
}
const icon = (name) => createElement(icons[name])
all('[data-i]').forEach((i) => i.replaceWith(icon(i.dataset.i)))
const el = (tag, txt, cls) => {
  const item = document.createElement(tag)
  if (cls) item.className = cls
  if (txt) item.textContent = txt
  return item
}
let state,
  busy = false,
  drawing = false,
  loaded,
  markCount = 0
const menu = $('#menu'),
  dialog = $('#dialog'),
  note = $('#note')
function error(msg) {
  $('#error').hidden = !msg
  $('#error').textContent = msg
}
async function fetchOk(url, opts) {
  const r = await request(url, opts)
  if (!r.ok) throw Error((await r.json()).error)
  return r
}
function addText(text) {
  if (busy) return
  note.value = (note.value.trim() ? note.value.trim() + '\n' : '') + text + '. '
  note.focus()
  ready()
}
const view = viewport(
  $('#mesh'),
  (zoom, face) => {
    $('#zoom span').textContent = Math.round(zoom * 100) + '%'
    $('#view span').textContent = face
  },
  addText
)
const paint = colorTool(view, () => state.versions.find((v) => v.id === state.current), update, error)
function ready() {
  $('#new').disabled = busy
  $('#versions').disabled = $('#step-back').disabled = $('#photo-ruler').disabled = busy || !!state?.pending
  const empty = busy || (!note.value.trim() && !markCount)
  $('#send').disabled = empty || !!(state?.pending && state.messages.at(-1)?.intent !== 'chat')
  $('#build').disabled = empty || !!state?.pending
  $('#hint').hidden = !!state?.current || !!state?.photo || !!markCount || busy
  $('#hint').textContent = 'Sketch a shape to get started'
  $('#attach span').textContent = markCount
    ? markCount + (markCount === 1 ? ' stroke' : ' strokes')
    : state?.current
      ? 'Mark up view'
      : state?.photo
        ? 'Photo'
        : 'Sketchpad'
}
const ink = pad($('#ink'), $('#mesh'), view, (count, color, undo, redo) => {
  markCount = count
  phone?.keepScale(count)
  $('#color span').style.background = color
  $('#undo').disabled = !undo
  $('#redo').disabled = !redo
  $('#clear').disabled = !count
  ready()
})
function setTool(t) {
  ink.tool(t)
  all('[data-tool]').forEach((b) => b.classList.toggle('selected', b.dataset.tool === t))
}
function draw(yes) {
  paint.close()
  view.measure.close()
  drawing = yes
  $('main').classList.toggle('drawing', yes)
  view.enable(!yes)
  $('#tools').hidden = !yes
  $('#toggle').hidden = yes
  $('#model').classList.add('selected')
  $('#fit').hidden = yes
  $('#versions').hidden = !state.current || yes
  $('#photo-ruler').hidden = !state.photo || !!state.current
  syncRevisionTools()
  $('#zoom').hidden = yes
  $('#view').hidden = !state.current
  $('#view').disabled = false
  $('#view').replaceChildren(
    ...(yes
      ? [icon('ArrowLeft'), 'Back to model']
      : [icon('View'), el('span', 'Isometric'), icon('ChevronDown')])
  )
  if (yes) $('#view').append(Object.assign(el('span'), { hidden: true }))
  $('#guide').replaceChildren(
    ...(yes
      ? [state.mode === 'local' ? 'Chat to discuss · Build to apply' : 'Send a message about these marks']
      : [icon('Mouse'), 'Drag to rotate · Scroll to zoom'])
  )
  if (!state.current) $('#guide').textContent = ''
  if (!yes) view.zoom(1)
  if (yes) phone?.showPad()
  ready()
}
function modal(title, info, label, done, large = false) {
  dialog.classList.toggle('large', large)
  dialog.querySelector('h2').textContent = title
  $('#details').replaceChildren(info)
  $('#ok').textContent = label
  $('#close').hidden = !done
  dialog.querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    dialog.close()
    done?.()
  }
  dialog.showModal()
}
$('#close').onclick = () => dialog.close()
function confirmDraft(fn) {
  if (markCount || note.value.trim())
    modal('Discard this draft?', 'Your unsent marks and message will be cleared.', 'Discard', fn)
  else fn()
}
function popup(anchor, rows, footer) {
  menu.replaceChildren()
  for (const row of rows) {
    if (!row) {
      menu.append(el('hr'))
      continue
    }
    const [label, fn, i, selected, detail] = row
    const link = typeof fn === 'string'
    const b = el(link ? 'a' : 'button', label, selected ? 'selected' : '')
    if (detail) {
      const caption = el('span', label, 'revision')
      caption.append(el('small', detail))
      b.replaceChildren(caption)
    }
    if (i) b.prepend(icon(i))
    if (link) {
      b.href = fn
      b.download = fn.endsWith('.zip')
        ? fn.split('/').pop()
        : exportName(state) + (fn.endsWith('/portable') ? '.napkin.json' : '.' + fn.split('/').pop())
    } else b.onclick = fn
    menu.append(b)
  }
  if (footer) menu.append(footer)
  menu.hidden = false
  const r = anchor.getBoundingClientRect()
  menu.style.left = Math.max(5, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px'
  menu.style.top =
    (r.bottom + menu.offsetHeight + 12 < innerHeight
      ? r.bottom + 6
      : Math.max(5, r.top - menu.offsetHeight - 6)) + 'px'
}
document.addEventListener('click', () => (menu.hidden = true), true)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') menu.hidden = true
  if (drawing && e.target === document.body && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    e.shiftKey ? ink.redo() : ink.undo()
  }
})
const appearance = $('#appearance')
function syncAppearance() {
  const { appearance: mode, theme } = document.documentElement.dataset
  appearance.replaceChildren(icon(theme === 'dark' ? 'Sun' : 'Moon'))
  appearance.title = 'Appearance · ' + (mode === 'system' ? 'System (' + theme + ')' : theme)
  ink.paint()
  view.measure.paint()
}
appearance.onclick = () => {
  const choices = [
    ['System', 'Monitor'],
    ['Light', 'Sun'],
    ['Dark', 'Moon']
  ]
  popup(
    appearance,
    choices.map(([label, symbol]) => {
      const mode = label.toLowerCase()
      return [
        label,
        () => window.napTheme(mode),
        symbol,
        mode === document.documentElement.dataset.appearance
      ]
    })
  )
  for (const b of menu.children) b.setAttribute('aria-pressed', b.classList.contains('selected'))
}
document.addEventListener('appearancechange', syncAppearance)
syncAppearance()

function showCredits() {
  const panel = el('section', credits.trim(), 'credits')
  const more = el('details')
  more.append(el('summary', 'View license texts'))
  const body = el('pre', 'Loading…')
  more.append(body)
  more.addEventListener('toggle', async () => {
    if (!more.open || body.dataset.loaded) return
    try {
      const response = await fetch('/licenses.txt')
      if (!response.ok) throw Error()
      body.textContent = await response.text()
      body.dataset.loaded = 'true'
    } catch {
      body.textContent = 'Could not open the license file. See the notices included in the package.'
    }
  })
  panel.append(more)
  modal('Credits · ' + version, panel, 'Done')
}
function nameProject(action) {
  const input = el('input')
  input.value = action === 'new' ? 'Untitled project' : state.name
  input.required = true
  input.maxLength = 70
  modal(
    action === 'new' ? 'New project' : 'Rename project',
    action === 'new'
      ? phone
        ? phone.projectChoices(input)
        : desktop.projectChoices(input, update, error, icon)
      : input,
    action === 'new' ? 'Start blank' : 'Rename',
    () => update({ action, name: input.value })
  )
  if (!phone || action !== 'new') input.select()
}
$('#new').onclick = () => confirmDraft(() => nameProject('new'))
$('#project').onclick = (e) =>
  popup(e.currentTarget, [
    ...(!state.current && state.versions.length
      ? [['Version history', () => showVersions($('#project')), 'History']]
      : []),
    ...(state.photo && state.current ? [['Trace photo again', () => restore(null), 'Pencil']] : []),
    ...(state.current ? [['Parts & features', showComponents, 'Layers']] : []),
    ['Rename project', () => nameProject('rename'), 'Pencil'],
    ['New example mug', () => confirmDraft(() => update({ action: 'mug' })), 'Box'],
    ['New glue-up jig', () => confirmDraft(() => update({ action: 'square' })), 'Box'],
    ['Credits and licenses', showCredits],
    null,
    ...state.projects.map((p) => [
      p.name,
      () => confirmDraft(() => update({ action: 'switch', key: p.id })),
      p.id === state.id ? 'Check' : 'FolderOpen',
      p.id === state.id
    ])
  ])
$('#export').onclick = (e) =>
  phone
    ? popup(e.currentTarget, phone.exports(state, error))
    : popup(e.currentTarget, [
        ...(state.versions.find((v) => v.id === state.current)?.kit
          ? [['Print kit (.zip)', '/examples/Napkincraft-Screw-Clamp.zip', 'Download'], null]
          : []),
        ...(!state.source && state.versions.find((v) => v.id === state.current)?.design
          ? [['Napkincraft (.json)', '/model/' + state.current + '/portable', 'Download']]
          : []),
        ...[
          'SolidCraft (.sc)',
          'STEP (.step)',
          'STL (.stl)',
          '3MF (.3mf)',
          ...(state.source ? [] : ['Script (.json)'])
        ].map((name) => [name, '/model/' + state.current + '/' + name.split('.')[1].slice(0, -1), 'Download'])
      ])
const restore = (key) => {
  if (key !== state.current) confirmDraft(() => update({ action: 'restore', key }))
}
function syncRevisionTools() {
  const index = state.versions.findIndex((v) => v.id === state.current)
  const parent = previous(state.versions, index)
  const back = $('#step-back')
  back.hidden = drawing || !parent
  if (parent) {
    back.title = 'Step back to V' + (state.versions.indexOf(parent) + 1)
    back.onclick = () => restore(parent.id)
  }
  const bodies = state.versions[index]?.bodies || []
  $('#parts').hidden = drawing || bodies.length < 2
  const count = bodies.filter(view.visible).length
  $('#parts span').textContent =
    'Parts ' + (count === bodies.length ? bodies.length : count + '/' + bodies.length)
  $('#parts').classList.toggle('selected', count < bodies.length)
}
function showVersions(anchor) {
  const numbers = new Map(state.versions.map((v, i) => [v.id, i + 1]))
  const captions = new Map()
  for (const m of state.messages)
    if (m.version && !captions.has(m.version)) captions.set(m.version, m.message)
  popup(
    anchor,
    state.versions
      .map(({ id, parent }, i) => {
        const from = numbers.get(parent)
        const label = 'Version ' + (i + 1) + (from ? ' · from V' + from : '')
        return [
          label,
          () => restore(id),
          state.current === id ? 'Check' : 'History',
          state.current === id,
          state.source && i === 0 ? 'Imported copy' : captions.get(id)
        ]
      })
      .reverse()
  )
}
$('#versions').onclick = () => showVersions($('#versions'))
const parts = $('#parts')
function showComponents() {
  const { bodies, design } = state.versions.find((v) => v.id === state.current)
  if (bodies.length > 1 && !drawing) return parts.click()
  const panel = el('section', '', 'part-info')
  for (const { name, bbox } of bodies) {
    const dimensions = bbox.max.map((x, i) => round(x - bbox.min[i])).join(' × ')
    panel.append(el('strong', name + ' · ' + dimensions + ' mm'))
  }
  if (bodies.length > 1) panel.append(el('div', 'Return to the model to show or hide parts.'))
  else {
    panel.append(el('div', 'One solid. Only separate parts can be hidden.'))
    if (design) {
      const list = el('ol')
      list.append(el('li', state.source ? 'Imported solid' : 'Base · ' + design.shape))
      for (const step of [...(design.features || []), ...(design.ops || [])]) {
        const title = step.op[0].toUpperCase() + step.op.slice(1)
        const details = [title, step.shape, step.side || step.target]
        const size = step.diameter ?? step.size ?? step.width
        if (size) details.push(size + ' mm')
        list.append(el('li', details.filter(Boolean).join(' · ')))
      }
      panel.append(list)
    }
  }
  modal('Parts & features', panel, 'Done')
}
function showPartsMenu() {
  const current = state.versions.find((v) => v.id === state.current)
  const bodies = current.bodies
  const hidden = bodies.filter((b) => !view.visible(b)).map((b) => b.name)
  function toggle(name) {
    if (name === undefined) hidden.length = 0
    else if (hidden.includes(name)) hidden.splice(hidden.indexOf(name), 1)
    else hidden.push(name)
    const scroll = menu.scrollTop
    view.showParts(hidden)
    syncRevisionTools()
    showPartsMenu()
    menu.scrollTop = scroll
  }
  popup(
    parts,
    [
      ['Show all parts', () => toggle(), 'Layers'],
      null,
      ...bodies.map((b) => [
        b.name,
        () => toggle(b.name),
        view.visible(b) ? 'Eye' : 'EyeOff',
        view.visible(b)
      ])
    ],
    el('small', 'View only · Exports include all parts', 'parts-note')
  )
  menu.firstChild.disabled = !hidden.length
  for (const [i, b] of bodies.entries()) {
    const button = menu.children[i + 2]
    button.setAttribute('aria-pressed', String(view.visible(b)))
    button.title = (view.visible(b) ? 'Hide ' : 'Show ') + b.name
    button.disabled = hidden.length === bodies.length - 1 && view.visible(b)
  }
}
parts.onclick = async () => {
  const v = state.versions.find((v) => v.id === state.current)
  parts.disabled = true
  paint.close()
  view.measure.close()
  try {
    await view.preparePaint(v.id, v.colors || [])
    if (state.current === v.id && !drawing && !paint.active() && !view.measure.active()) showPartsMenu()
  } catch {
    error('Could not load the parts list.')
  } finally {
    parts.disabled = false
  }
}
$('#photo-ruler').onclick = () => measurePhoto(state.photo, addText)
$('#view').onclick = (e) => {
  if (drawing) {
    const back = () => {
      ink.reset(true)
      draw(false)
    }
    if (markCount)
      modal('Clear markup?', 'Going back to the model removes these unsent marks.', 'Clear marks', back)
    else back()
  } else
    popup(
      e.currentTarget,
      Object.values(viewNames).map((s) => [s, () => view.orient(s), 'Box'])
    )
}
$('#fit').onclick = () => view.orient('Isometric')
$('#in').onclick = () => view.zoom(1.2)
$('#out').onclick = () => view.zoom(1 / 1.2)
$('#markup').onclick = $('#attach').onclick = () => draw(true)
$('#model').onclick = () =>
  paint.active() ? paint.close() : view.measure.active() ? view.measure.close() : view.orient('Isometric')
$('#measure').onclick = () => {
  paint.close()
  view.measure.active() ? view.measure.close() : view.measure.open(state.current)
}
all('[data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)))
for (const action of ['undo', 'redo', 'clear']) $('#' + action).onclick = ink[action]
$('#color').onclick = (e) => {
  popup(
    e.currentTarget,
    ink.colors.map((c) => ['', () => ink.choose(c)])
  )
  ;[...menu.children].forEach((b, i) => {
    b.className = 'swatch'
    b.style.background = ink.colors[i]
    b.title = ink.colors[i]
  })
}
function connect() {
  const info = el(
    'div',
    'Add this Streamable HTTP server to your preferred MCP client. Ask your agent to call read_napkin and reply_to_napkin.\n\nThe agent can read this project’s chat and pending sketch. You control when it receives a request.'
  )
  info.append(el('code', location.origin + '/mcp'))
  modal('Connect an MCP agent', info, 'Use MCP', () => update({ action: 'mode', mode: 'mcp' }))
}
$('#connections').onclick = () =>
  phone ? phone.connect(modal, update) : openConnections(state, update, fetchOk)
$('#mode').onclick = (e) =>
  popup(e.currentTarget, [
    ...state.connections
      .filter((a) => !a.locked)
      .map((a) => [
        a.label,
        () => update({ action: 'mode', mode: 'ai:' + a.id }),
        'MessagesSquare',
        state.mode === 'ai:' + a.id
      ]),
    ['AI connections', () => $('#connections').click(), 'Plug'],
    ...(state.bobAvailable
      ? [
          [
            'Bob · DeepSeek V4 Flash',
            () =>
              modal(
                'Use Bob Assistant?',
                'Each message sends this project’s recent chat, modeling steps, dimensions and stroke coordinates to Bob through MCP. Bob can retain conversation history. Send lets Bob answer or revise the model. Ask only keeps it unchanged.',
                'Use Bob',
                () => update({ action: 'mode', mode: 'bob' })
              ),
            'MessagesSquare',
            state.mode === 'bob'
          ]
        ]
      : []),
    ['Local tools', () => update({ action: 'mode', mode: 'local' }), 'Box', state.mode === 'local'],
    ...(phone ? [] : [['Connect MCP agent', connect, 'Plug', state.mode === 'mcp']])
  ])
$('#cancel').onclick = () => update({ action: 'cancel' })
function sketch() {
  const div = el('div')
  div.innerHTML = `<svg class="doodle" viewBox="0 0 282 153" fill="none">
    <defs><pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r=".85" fill="var(--dots)"/></pattern></defs>
    <rect width="282" height="153" fill="url(#dots)"/>
    <g transform="rotate(-2 140 75)" stroke-linejoin="round" stroke-linecap="round">
    <g stroke="currentColor" stroke-width="2.2">
    <path d="M50 117 Q43 116 44 102 L45 35 Q44 21 60 22 Q137 20 222 23 Q236 22 235 38 L236 102 Q236 116 221 116 Q134 117 50 117Z"/>
    <path d="M51 113 Q46 110 48 81 L48 32 Q49 24 63 25 L220 25 Q232 24 232 34 L233 102 Q234 114 223 113 L52 114" opacity=".45" stroke-width="1.4"/>
    <path d="M157 24 Q155 57 157 114 M161 24 Q161 62 160 115 M160 68 Q196 69 232 68 M161 71 L233 72"/>
    </g>
    <g stroke="var(--purple)" stroke-width="1.6"><path d="M44 123 L44 137 M46 131 L102 131 M53 127 L46 131 L53 135 M176 132 L235 131 L228 127 M228 135 L235 131 M236 123 L236 138"/></g>
    <text x="111" y="137" fill="var(--purple)" font-family="Caveat" font-size="21">180 mm</text>
    </g></svg>`
  return div.firstChild
}
const viewNames = {
  iso: 'Isometric',
  top: 'Top',
  right: 'Right',
  front: 'Front',
  bottom: 'Bottom',
  left: 'Left',
  back: 'Back'
}
function renderChat() {
  const thread = $('#thread')
  thread.replaceChildren()
  function agent(message, version, show, remote, assistant) {
    const item = el('div', '', 'msg')
    const author = el('div', '', 'author'),
      img = el('img')
    img.src = '/mark.svg'
    author.append(img, assistant || (show || remote ? 'Design agent' : 'Napkincraft'))
    if (version) {
      const tag = el('button', 'V' + (1 + state.versions.findIndex((v) => v.id === version)), 'version')
      tag.onclick = () => restore(version)
      tag.title = 'View this revision'
      author.append(tag)
    }
    item.append(author, message)
    if (version && version === state.current) {
      const { bodies, kit } = state.versions.find((v) => v.id === version)
      const size = [0, 1, 2].map((i) =>
        round(Math.max(...bodies.map((b) => b.bbox.max[i])) - Math.min(...bodies.map((b) => b.bbox.min[i])))
      )
      const summary = el(
        'div',
        size.join(' × ') +
          ' mm' +
          (bodies.length > 1 ? ' · ' + bodies.length + ' parts' : '') +
          (kit ? ' · ' + kit.board + ' mm boards' : ''),
        'measured'
      )
      summary.title = phone
        ? 'Overall dimensions on this device'
        : 'Overall dimensions measured by SolidCraft'
      item.append(summary)
    }
    if (show && version && version === state.current && !state.pending) {
      const edit = el('button', 'Mark up ' + viewNames[show].toLowerCase() + ' view', 'edit-view')
      edit.prepend(icon('PencilLine'))
      edit.onclick = () => {
        const start = () => {
          ink.reset(true)
          view.orient(viewNames[show])
          draw(true)
        }
        if (markCount) modal('Replace markup?', 'This clears your unsent strokes.', 'Replace', start)
        else start()
      }
      item.append(edit)
    }
    thread.append(item)
  }
  for (const m of state.messages) {
    if (m.role === 'agent') agent(m.message, m.version, m.show_view, m.remote, m.assistant)
    else {
      const block = el('div', '', 'msg user')
      if (m.example || m.strokesCount || m.photoLocal || (m.photoSent && !m.source) || (phone && m.image)) {
        const img = m.example ? sketch() : el('img')
        if (!m.example) {
          img.src = phone ? m.image : '/picture/' + m.key
          img.alt = 'Submitted sketch'
        }
        img.onclick = () => modal('Your sketch', img.cloneNode(true), 'Close', null, true)
        block.append(img)
      }
      if (phone && m.mode === 'ai:phone' && (m.image || m.photoSent))
        block.append(
          el('div', m.photoSent ? 'Photo sent to DeepSeek' : 'Image kept on phone', 'photo-receipt')
        )
      if (!phone && (m.photoSent || m.photoLocal))
        block.append(
          el(
            'div',
            m.photoSent
              ? m.mode === 'mcp'
                ? 'Photo shared with MCP'
                : 'Photo sent to agent'
              : 'Photo kept on computer',
            'photo-receipt'
          )
        )
      block.append(el('div', m.message))
      if (
        state.mode === 'local' &&
        !phone &&
        m.key &&
        m.mode !== 'mcp' &&
        m.strokesCount &&
        m.intent !== 'chat'
      ) {
        const index = state.versions.findIndex((v) => v.id === m.source)
        const from = index < 0 ? 'sketch' : 'V' + (index + 1)
        const retry = el('button', 'Rebuild from ' + from, 'retry')
        retry.prepend(icon('History'))
        retry.onclick = () =>
          confirmDraft(() =>
            modal(
              'Rebuild from ' + from + '?',
              'Use the original marks and instructions to create a new version. Your saved versions will stay available.',
              'Rebuild',
              () => update({ action: 'retry', key: m.key })
            )
          )
        block.append(retry)
      }
      if (
        state.mode === 'bob' &&
        m.key &&
        m.mode === 'local' &&
        m.source === state.current &&
        m.intent === 'chat'
      ) {
        const retry = el('button', 'Send to Bob', 'retry')
        retry.prepend(icon('ArrowUp'))
        retry.onclick = () => confirmDraft(() => update({ action: 'retry', key: m.key }))
        block.append(retry)
      }
      thread.append(block)
    }
  }
  const last = state.messages.at(-1)
  if (!state.pending && last?.role === 'agent' && last.choices?.length) {
    const choices = el('div', '', 'suggestions')
    for (const label of last.choices) {
      const button = el('button', label)
      button.onclick = () => {
        note.value = (note.value.trim() ? note.value.trim() + ' ' : '') + label
        note.focus()
        ready()
      }
      choices.append(button)
    }
    thread.append(choices)
  }
  const active = state.versions.find((v) => v.id === state.current)
  if (active?.kit) {
    const links = el('div', '', 'suggestions')
    const files = el('a', 'Print kit · base, pads & instructions')
    files.href = '/examples/Napkincraft-Screw-Clamp.zip'
    files.download = 'Napkincraft-Screw-Clamp.zip'
    const check = el('button', 'Measure both gaps')
    check.prepend(icon('Ruler'))
    check.onclick = () => {
      if (drawing && markCount) return error('Finish your markup before measuring.')
      if (drawing) draw(false)
      paint.close()
      view.showParts([])
      syncRevisionTools()
      view.orient('Top')
      view.measure.open(state.current, true)
    }
    links.append(check, files)
    thread.append(links)
  }
  if (!phone && JSON.stringify(active?.design) === JSON.stringify(clampingSquare)) {
    const links = el('div', '', 'suggestions')
    const instructions = el('a', 'Clamp placement')
    instructions.href = '/examples/Glue-up.png'
    instructions.target = '_blank'
    instructions.rel = 'noopener'
    const files = el('a', '120 mm print kit')
    files.href = '/examples/Napkincraft-Corner-Jig.zip'
    files.download = 'Napkincraft-Corner-Jig.zip'
    links.append(instructions, files)
    if (!state.pending) {
      const add = el('button', 'Add screw clamps')
      add.onclick = () => confirmDraft(() => update({ action: 'clamp' }))
      links.append(add)
    }
    thread.append(links)
  }
  if (
    !state.pending &&
    !state.source &&
    active?.design &&
    state.mode === 'local' &&
    !['loft', 'revolve', 'sphere'].includes(active.design.shape)
  ) {
    const tray = state.versions.find((v) => v.id === state.current)?.design?.shape === 'tray'
    const suggestions = el('div', '', 'suggestions')
    const handle = active.design.ops?.find((o) => o.op === 'handle')
    for (const label of handle
      ? ['Move handle to ' + (handle.side === 'left' ? 'right' : 'left'), 'Remove handle']
      : [
          'Make it taller',
          tray ? 'Four compartments' : 'Make it wider',
          ...(phone ? [] : ['Mark up view'])
        ]) {
      const button = el('button', label)
      button.onclick = () => {
        if (label === 'Mark up view') draw(true)
        else {
          note.value = label
          note.focus()
          ready()
        }
      }
      suggestions.append(button)
    }
    thread.append(suggestions)
  }
  thread.scrollTop = thread.scrollHeight
}
async function render(next) {
  const changedMode = next.mode !== state?.mode
  const projectChanged = next.id !== state?.id
  const changed = projectChanged || next.current !== loaded
  if (projectChanged) {
    $('#thread').replaceChildren()
    $('#photo-option')?.remove()
    note.value = ''
  }
  state = next
  $('#project span').textContent = state.name
  document.title = state.name + ' · Napkincraft'
  const live = state.mode !== 'local'
  const bob = state.mode === 'bob'
  const external = state.mode.startsWith('ai:')
  const profile = state.connections.find((a) => state.mode === 'ai:' + a.id)
  const disconnected = external && (!profile || profile.locked)
  $('#connections').disabled = !!state.pending
  $('#mode span').textContent = external
    ? profile?.label || 'Reconnect'
    : bob
      ? 'Bob · DS Flash'
      : live
        ? 'MCP'
        : 'Local'
  $('#mode').title = bob ? 'Bob Assistant · configured for DeepSeek V4 Flash' : 'Choose an agent'
  $('#send').replaceChildren(icon('MessagesSquare'), live ? 'Ask only' : 'Chat')
  $('#send').title = live ? 'Ask without editing (Ctrl or ⌘ + Enter)' : 'Chat without editing (Enter)'
  $('#build').replaceChildren(icon(live ? 'ArrowUp' : 'Box'), live ? 'Send' : 'Build')
  if (phone?.selectedApp(state.mode)) $('#build').replaceChildren(icon('ArrowUp'), 'Share')
  $('#build').title = live
    ? 'Send a message or request a change (Enter)'
    : 'Build a revision (Ctrl or ⌘ + Enter)'
  $('#pending').hidden = !state.pending
  $('#mode').disabled = $('#paint').disabled = !!state.pending
  $('#attach').disabled = $('#markup').disabled = !!state.pending
  $('#ink').style.pointerEvents = state.pending ? 'none' : ''
  $('#tools').style.visibility = state.pending ? 'hidden' : ''
  $('#hint').style.visibility = state.pending ? 'hidden' : ''
  if (state.pending && !state.current) $('#guide').textContent = 'Waiting for a reply…'
  $('#export').disabled = !state.current
  $('#versions span').textContent = 'V' + (1 + state.versions.findIndex((v) => v.id === state.current))
  $('.foot').textContent = disconnected
    ? 'Open AI connections to unlock or reconnect'
    : profile
      ? profile.model
      : bob
        ? 'DeepSeek V4 Flash via Bob'
        : live
          ? 'External MCP agent'
          : 'Local rules · Enter chats · Ctrl + Enter builds'
  if (profile?.kind === 'chatgpt') {
    const usage = el('a', 'Manage usage ↗')
    usage.href = 'https://chatgpt.com/settings/usage'
    usage.target = '_blank'
    usage.rel = 'noreferrer'
    $('.foot').replaceChildren('Using ChatGPT plan · ', usage)
  }
  note.placeholder = 'Ask a question or describe a change…'
  if (changed) {
    phone?.showPad()
    const data = state.current
      ? await (await fetchOk('/model/' + state.current + '/stl')).arrayBuffer()
      : null
    const orientation = state.versions.find((v) => v.id === state.current)?.show_view
    paint.close()
    menu.hidden = true
    view.load(data, viewNames[orientation])
    await ink.reference(!state.current && state.photo)
    ink.reset(!!state.current)
    const colors = state.versions.find((v) => v.id === state.current)?.colors
    if (colors?.length) await view.preparePaint(state.current, colors)
    loaded = state.current
    setTool('pen')
    draw(!state.current)
  }
  if (!changed && changedMode) draw(drawing)
  if (state.pending && !state.current && !markCount) {
    const bg = $('#stage').style
    bg.background = 'url(/picture/' + state.pending + ') center/contain no-repeat'
  } else $('#stage').style.background = ''
  if (!state.pending && !changed && state.current && state.messages.at(-1)?.show_view && !drawing)
    view.orient(viewNames[state.messages.at(-1).show_view])
  if (!state.pending && !state.current) $('#guide').textContent = ''
  renderChat()
  if (phone) phone.syncPhoto(state)
  else desktop.syncPhoto(state, profile)
  phone?.syncExchange(state, update)
  ready()
}
async function update(body) {
  if (busy) return
  busy = true
  const opening = ['new', 'import', 'mug', 'square', 'switch'].includes(body?.action)
  if (opening) document.body.classList.add('opening-project')
  if (phone) phone.wait(true)
  error('')
  const talking =
    body?.action === 'send' &&
    !phone?.selectedApp(state.mode) &&
    (state.mode === 'bob' || state.mode.startsWith('ai:'))
  if (talking) {
    const thread = $('#thread')
    const sent = el('div', body.request.text || 'Sketch', 'msg user')
    thread.append(
      sent,
      el('div', state.mode === 'bob' ? 'Bob is thinking…' : 'Waiting for your model…', 'thinking')
    )
    thread.scrollTop = thread.scrollHeight
    note.value = ''
    note.readOnly = true
    $('#ink').style.pointerEvents = 'none'
  }
  $('#loading').hidden = !(
    !state ||
    body?.request?.intent === 'build' ||
    ['retry', 'restore', 'clamp', 'paint', 'import', 'mug'].includes(body?.action)
  )
  ready()
  try {
    const opts = body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, token: state.token })
        }
      : {}
    const next = await (await fetchOk('/api', opts)).json()
    if (
      body?.request?.intent === 'chat' ||
      (body?.request?.intent === 'auto' && next.current === state.current)
    )
      note.value = ''
    else if (
      ['send', 'new', 'import', 'switch', 'restore', 'retry', 'square', 'mug', 'clamp'].includes(body?.action)
    ) {
      note.value = ''
      ink.reset(!!next.current)
      if (next.current && body.action === 'send') draw(false)
    }
    if (phone && body?.action === 'cancel-share') note.value = state.exchange.request.text
    await render(next)
    if (body?.action === 'import' && next.source && /\.stl$/i.test(body.file.name)) {
      const flag = 'napkin-stl-copy-notice'
      if (!localStorage.getItem(flag)) {
        modal(
          'You’re editing a copy',
          'Your original STL stays untouched. Step back through edits or choose V1 in version history to return to the imported shape. Exports get a new filename.',
          'Got it'
        )
        localStorage.setItem(flag, '1')
      }
    }
  } catch (e) {
    if (talking) {
      note.value = body.request.text
      renderChat()
    }
    phone?.showError(e.message)
    error(e.message)
  } finally {
    if (talking) {
      note.readOnly = false
      $('#ink').style.pointerEvents = ''
      if (!phone) note.focus()
    }
    busy = false
    if (opening) document.body.classList.remove('opening-project')
    if (phone) phone.wait(false)
    $('#loading').hidden = true
    ready()
  }
}
note.oninput = ready
note.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    const modifier = e.ctrlKey || e.metaKey
    const primary = state.mode !== 'local'
    $(primary !== modifier ? '#build' : '#send').click()
  }
}
function submit(intent) {
  if (phone) note.blur()
  if (
    state.mode.startsWith('ai:') &&
    !state.connections.some((a) => !a.locked && 'ai:' + a.id === state.mode)
  )
    return $('#connections').click()
  const request = { ...ink.capture(note.value.trim(), state.current), intent }
  if (phone ? phone.takePhotoConsent() : $('#send-photo')?.checked) {
    request.sharePhoto = true
    if (!phone) $('#send-photo').checked = false
  }
  update({ action: 'send', request })
}
$('#send').onclick = () => submit('chat')
$('#build').onclick = () => submit(state.mode === 'local' ? 'build' : 'auto')
if (phone) phone.setup()
await update()
if (phone) phone.listenForFiles(update)
if (!phone)
  setInterval(async () => {
    if (busy) return
    try {
      const token = await (await fetchOk('/token')).text()
      if (token !== state?.token) await update()
    } catch {
      error('Connection lost. Check that Napkincraft is running.')
    }
  }, 1200)
