import { patchColors } from './src/colors.js'
import { clampCommands } from './jig.js'
import { converse } from './assistant.js'
import { discuss } from './src/discuss.js'
import { mkdir, readFile, writeFile, rename, rm, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID as id } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { validate } from './src/portable.js'
import { example, clampingSquare, round } from './src/design.js'
import { planPart as plan, sampleMug } from './src/planner.js'
import {
  importSolid,
  paintModel,
  measure,
  topology,
  build,
  compile,
  revisedCommands,
  checkScript,
  exportFile,
  snapshot
} from './cad.js'

export async function workspace(root, assistant = converse, providers) {
  await mkdir(root, { recursive: true, mode: 0o700 })
  const events = new EventEmitter()
  const path = join(root, 'workspace.json')
  let state,
    locked = false
  const blank = (name, mode = 'local') => ({
    id: id(),
    name,
    mode,
    messages: [],
    versions: [],
    pending: null,
    current: null
  })
  const active = () => state.projects.find((p) => p.id === state.active)
  const revision = (key = active().current) => {
    const rev = active().versions.find((v) => v.id === key)
    if (!rev) throw Error('No such model in this project.')
    return rev
  }
  const dir = (key) => join(root, revision(key).id)
  async function save(next) {
    next.token = id()
    await writeFile(path + '.tmp', JSON.stringify(next))
    await rename(path + '.tmp', path)
    state = next
    events.emit('change')
  }
  const scriptFor = async (v) =>
    v
      ? JSON.parse(await readFile(join(root, v.id, 'design.json'), 'utf8')).commands.filter(
          (c) => c.command !== 'appearance.assign'
        )
      : []
  // Desktop keeps the original STEP coordinate system, including any offset.
  const sourceBounds = (p) => (p.source ? p.versions[0].bodies[0].bbox : null)
  const suggestions = (choices) =>
    Array.isArray(choices)
      ? choices.filter((c) => typeof c === 'string' && c.trim() && c.length <= 80).slice(0, 3)
      : undefined
  async function publish(
    p,
    { design, commands, message, show_view, assistant, colors: patch, imported, portable }
  ) {
    const current = p.current && revision(p.current)
    const painting = !!patch && !design && !commands
    if (painting) {
      if (!current) throw Error('Build a model before coloring it.')
      if (current.design) design = current.design
      else commands = await scriptFor(current)
      show_view ??= current.show_view
    }
    const folder = id()
    if (design) design = validate(design)
    let script
    if (imported) script = { commands: [] }
    else if (commands) script = checkScript(commands)
    else if (p.source) {
      const base = p.versions[0].design
      if (
        !design ||
        ['shape', 'width', 'height', 'depth', 'radius'].some((k) => design[k] !== base[k]) ||
        design.features.length
      )
        throw Error('Imported geometry is fixed. Use ops for edits on this solid.')
      script = { commands: [], ops: design.ops }
    } else script = compile(design)
    const dest = join(root, folder)
    await mkdir(dest)
    try {
      if (imported) {
        await importSolid(dest, imported.bytes, imported.format)
        p.source = folder
      } else if (p.source) await copyFile(join(root, p.source, 'source.step'), join(dest, 'source.step'))
      const bodies = await build(dest, script, !!p.source, { starter: !state })
      if (imported) {
        if (bodies.length !== 1) throw Error('Import one closed solid at a time.')
        const { min, max } = bodies[0].bbox
        const [width, depth, height] = max.map((v, i) => round(v - min[i]))
        design = validate({ shape: 'box', width, depth, height, features: [] })
      }
      if (portable && patch?.length) {
        if (patch.some((c) => c.face))
          message +=
            ' Face colors are specific to the original CAD engine. Only whole-part colors were imported.'
        patch = patch.filter((c) => !c.face).map((c) => ({ ...c, body: bodies[0].name }))
        if (!patch.length) patch = undefined
      }
      const previous = current?.colors || []
      let colors = []
      if (previous.length || patch) {
        const faces =
          (patch || []).some?.((c) => c?.face) || previous.some((c) => c.face) ? await topology(dest) : []
        const exists = (c) =>
          bodies.some((b) => b.name === c.body) &&
          (!c.face || faces.find((b) => b.name === c.body)?.faces.some((f) => f.name === c.face))
        colors = previous.filter(exists)
        if (patch) {
          colors = patchColors(colors, patch)
          if (!patch.every(exists)) throw Error('Choose a current part or face by name.')
        }
        if (colors.length) await paintModel(dest, script, colors)
      }
      const samePaint = JSON.stringify(colors) === JSON.stringify(previous)
      if (painting && samePaint) throw Error('The model already has that color.')
      if (
        commands &&
        samePaint &&
        p.current &&
        JSON.stringify(bodies) === JSON.stringify(revision(p.current).bodies) &&
        (await readFile(join(dest, 'model.stl'))).equals(await readFile(join(dir(p.current), 'model.stl')))
      )
        throw Error('The proposed steps left the model unchanged. Check the target and position.')
      if (design && bodies.length !== 1)
        throw Error('Place each mark inside the part so it stays in one piece.')
      if (design && p.current) {
        const prev = revision(p.current)
        if (
          prev.design &&
          !design.ops &&
          !prev.design.ops &&
          design.shape === prev.design.shape &&
          design.width === prev.design.width &&
          design.depth === prev.design.depth &&
          design.height === prev.design.height &&
          design.features.length > prev.design.features.length
        ) {
          const delta = bodies[0].volume_mm3 - prev.bodies[0].volume_mm3
          const op = design.features.at(-1).op
          if (['cut', 'pocket'].includes(op) ? delta >= -1e-6 : delta <= 1e-6)
            throw Error('That mark missed the solid. Try marking a flat surface.')
        }
      }
      const stock = commands?.find(
        (c) => c.command === 'parameters.add' && c.params.name === 'BoardThickness'
      )
      const board = Number.parseFloat(stock?.params.expression)
      const kit =
        board >= 12 &&
        board <= 25 &&
        JSON.stringify(commands) === JSON.stringify(clampCommands(clampingSquare, board).commands)
          ? { board }
          : undefined
      if (kit && !painting) {
        const before = p.versions.find((v) => v.id === p.current)?.kit
        if (before)
          message =
            'I moved both pads to fit ' +
            board +
            ' mm boards. The printed parts stay the same. Turn the bolts to adjust the gap.'
        else
          message =
            'I added two outside screw clamps. The pads are shown for ' +
            board +
            ' mm boards and adjust from 12 to 25 mm. Print one base and two pads. You’ll need two fully threaded M8 × 50 mm bolts and two M8 nuts. ' +
            (p.mode === 'local'
              ? 'To preview a different fit, enter a thickness like “20 mm” and choose Build.'
              : 'Want to try a different board thickness?')
      }
      p.versions.push({ id: folder, design, kit, colors, bodies, parent: p.current, show_view })
      p.current = folder
      p.messages.push({ role: 'agent', message, version: folder, show_view, assistant })
      p.pending = null
    } catch (e) {
      await rm(dest, { recursive: true, force: true })
      throw e
    }
  }
  try {
    state = JSON.parse(await readFile(path, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    const p = blank('Desk organizer')
    p.messages.push({
      role: 'user',
      example: true,
      message: 'Turn this into a desk organizer with three compartments and rounded corners.'
    })
    await publish(p, {
      design: example,
      message: 'I made a tray with one large compartment and two smaller ones. It’s 180 × 112 × 28 mm.'
    })
    await save({ active: p.id, projects: [p] })
  }
  function view() {
    const p = active()
    return {
      token: state.token,
      projects: state.projects.map(({ name, id }) => ({ name, id })),
      ...p,
      messages: p.messages.map(({ strokes, camera, ...m }) => ({ ...m, strokesCount: strokes?.length }))
    }
  }
  async function answer(p, entry, image) {
    const label = p.mode === 'bob' ? 'Bob' : providers?.label(p.mode)
    const current = p.current && revision(p.current)
    const context = current && { ...current, commands: await scriptFor(current) }
    let repair
    for (let attempt = 0; attempt < 2; attempt++) {
      let result
      try {
        result = await assistant(p, context, entry, (prompt) => providers.ask(p.mode, prompt, image), repair)
        if ((result.design || result.commands || result.colors) && entry.intent !== 'chat')
          await publish(p, { ...result, assistant: label })
        else
          p.messages.push({
            role: 'agent',
            assistant: label,
            intent: 'chat',
            message: result.message,
            choices: suggestions(result.choices)
          })
        return
      } catch (e) {
        if (!result && e.proposal === undefined && !repair) throw e
        if (attempt || entry.intent === 'chat') {
          p.messages.push({
            role: 'agent',
            intent: 'chat',
            message:
              entry.intent === 'chat'
                ? 'I couldn’t read the answer. Could you rephrase your question?'
                : 'I couldn’t build that change. I kept the previous version and your request. Which part should we tackle first?'
          })
          return
        }
        repair = {
          instruction:
            'The proposal failed and was discarded. Correct it against the original model, or ask a helpful question.',
          error: e.message.replaceAll(root, '[project]').slice(0, 700),
          proposal: e.proposal ?? JSON.stringify(result).slice(0, 12000)
        }
      }
    }
  }
  async function update({
    action,
    token,
    name,
    key,
    mode,
    request,
    message,
    commands,
    design,
    show_view,
    changes,
    append,
    choices,
    colors,
    clamp,
    file
  }) {
    if (locked || token !== state.token)
      throw Error('The project changed or is busy. Refresh before trying again.')
    locked = true
    try {
      const p = structuredClone(active())
      const next = { active: p.id, projects: state.projects.map((q) => (q.id === p.id ? p : q)) }
      const pending = p.pending && p.messages.find((m) => m.key === p.pending)
      const auto = request?.intent === 'auto' && p.mode !== 'local'
      const chat = !auto && request?.intent !== 'build'
      if (action === 'import') {
        if (
          !file ||
          typeof file.name !== 'string' ||
          typeof file.data !== 'string' ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(file.data)
        )
          throw Error('Choose a valid file.')
        const bytes = Buffer.from(file.data, 'base64')
        if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw Error('Choose a file up to 5 MB.')
        const title = file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[\x00-\x1f/\\]/g, ' ')
          .trim()
          .slice(0, 70)
        const project = blank(title || 'Import', p.mode)
        const format = file.name.split('.').at(-1).toLowerCase()
        if (file.photo === true) {
          if (bytes[0] !== 255 || bytes[1] !== 216) throw Error('Choose a valid photo.')
          project.photo = 'data:image/jpeg;base64,' + file.data
          project.messages.push({
            role: 'agent',
            message:
              'Trace the outline and add a real measurement, like “80 mm wide, 6 mm thick”. Check the photo box to share the picture with a compatible agent.'
          })
        } else if (format === 'json') {
          let obj
          try {
            obj = JSON.parse(bytes.toString('utf8'))
          } catch {
            throw Error('Choose Napkincraft design JSON.')
          }
          const design = validate(obj?.design ?? obj)
          await publish(project, {
            design,
            portable: true,
            colors: obj.colors?.length ? patchColors([], obj.colors) : undefined,
            message: 'Opened an editable Napkincraft design.'
          })
        } else if (['step', 'stp', 'stl'].includes(format)) {
          await publish(project, {
            imported: { format, bytes },
            message:
              'Opened a working copy. V1 keeps the imported shape. Mark a face for a hole or use your agent to add features.' +
              (format === 'stl' ? ' STL coordinates are in millimeters.' : '')
          })
        } else throw Error('Choose a photo, STEP, STL or Napkincraft design JSON.')
        next.projects.push(project)
        next.active = project.id
      } else if (action === 'mug') {
        const project = blank('Upright mug', p.mode)
        await publish(project, {
          design: sampleMug,
          portable: true,
          colors: [{ body: 'Part', color: '#f5bb20' }],
          message: 'An 84 mm mug with a 4 mm wall and a 6 mm floor. Choose Front to inspect the handle.'
        })
        next.projects.push(project)
        next.active = project.id
      } else if (action === 'square') {
        const project = blank('90° glue-up jig', p.mode)
        await publish(project, {
          design: clampingSquare,
          message:
            'The 120 mm legs meet at 90°. The clipped corner clears glue and the center opening takes two clamp jaws. Print flat at 100% scale. The rails are 16 mm wide and the jig is 24 mm thick.'
        })
        next.projects.push(project)
        next.active = project.id
      } else if (action === 'new' || action === 'rename') {
        if (typeof name !== 'string' || !name.trim() || name.length > 70)
          throw Error('Name your project in 1–70 characters.')
        if (action === 'new') {
          const project = blank(name.trim(), p.mode)
          next.projects.push(project)
          next.active = project.id
        } else p.name = name.trim()
      } else if (action === 'switch' && next.projects.some((q) => q.id === key)) {
        next.active = key
      } else if (action === 'cancel' && p.pending) {
        p.pending = null
        p.messages.push({ role: 'agent', message: 'Request canceled.' })
      } else if (action === 'reply' && p.pending && p.pending === key) {
        if ([commands, design, changes || append, clamp].filter(Boolean).length > 1)
          throw Error('Choose one geometry option.')
        if (pending.intent === 'chat' && (commands || design || changes || append || clamp || colors))
          throw Error(
            'This is a chat-only request. Reply with a message alone. The user can choose Build to make a revision.'
          )
        if (clamp) commands = clampCommands(p.current && revision(p.current).design, clamp.board).commands
        if (changes || append)
          commands = revisedCommands(await scriptFor(p.current && revision(p.current)), { changes, append })
        if (commands || design || colors)
          await publish(p, { colors, commands, design: design && validate(design), message, show_view })
        else {
          p.messages.push({
            role: 'agent',
            message,
            choices: suggestions(choices),
            remote: true,
            intent: pending.intent
          })
          p.pending = null
        }
      } else if (p.pending && !(pending.intent === 'chat' && action === 'send' && chat))
        throw Error('Cancel the pending request first.')
      else if (action === 'paint') {
        if (!colors) throw Error('Choose a color.')
        await publish(p, { colors, message: 'Updated model colors. All dimensions stayed the same.' })
      } else if (action === 'clamp') {
        const { commands } = clampCommands(revision().design, 18)
        await publish(p, { commands, show_view: 'iso' })
      } else if (action === 'retry' && p.mode === 'bob') {
        const previous = p.messages.find((m) => m.key === key && m.role === 'user')
        if (!previous || previous.mode !== 'local' || previous.source !== p.current)
          throw Error('Choose a local message for this version.')
        await answer(p, { ...previous, intent: 'auto' })
      } else if (action === 'retry' && p.mode === 'local') {
        const entry = p.messages.find((m) => m.key === key && m.role === 'user')
        if (!entry || entry.intent === 'chat') throw Error('Choose a previous build request.')
        p.current = entry.source
        const source = p.current && revision(p.current).design
        if (p.current && !source) throw Error('Choose an AI connection or MCP to edit this model.')
        const result = plan(source, { onSolid: sourceBounds(p), text: entry.message, strokes: entry.strokes })
        p.messages.push({
          role: 'user',
          message: 'Rebuild from the original sketch. ' + entry.message,
          intent: 'build'
        })
        await publish(p, result)
      } else if (action === 'restore' && p.photo && key === null) {
        p.current = null
      } else if (action === 'restore') {
        p.current = revision(key).id
        p.messages.push({
          role: 'agent',
          message: 'Restored version ' + (p.versions.findIndex((v) => v.id === key) + 1) + '.',
          version: key
        })
      } else if (
        action === 'mode' &&
        (['local', 'mcp'].includes(mode) || providers?.available(mode) || (!providers && mode === 'bob'))
      )
        p.mode = mode
      else if (action === 'send') {
        if (
          typeof request.text !== 'string' ||
          request.text.length > 5000 ||
          !Array.isArray(request.strokes) ||
          request.strokes.length > 100 ||
          (!request.text.trim() && !request.strokes.length)
        )
          throw Error('Add a sketch or a short message.')
        if (!/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(request.image))
          throw Error('Expected a PNG from the sketchpad.')
        const share =
          !!p.photo && request.sharePhoto === true && (p.mode === 'mcp' || p.mode.startsWith('ai:'))
        const entry = {
          photoSent: share,
          photoLocal: !!p.photo && !p.current && !share,
          role: 'user',
          key: id(),
          intent: auto ? 'auto' : chat ? 'chat' : 'build',
          mode: p.mode,
          message: request.text,
          strokes: request.strokes,
          camera: request.camera,
          source: p.current
        }
        if (
          !chat &&
          p.mode === 'local' &&
          p.current &&
          !revision(p.current).design &&
          !revision(p.current).kit
        )
          throw Error('Choose an AI connection or MCP to edit this model.')
        await writeFile(join(root, entry.key + '.png'), Buffer.from(request.image.split(',')[1], 'base64'))
        p.messages.push(entry)
        if (p.mode === 'bob' || p.mode.startsWith('ai:')) {
          try {
            await answer(
              p,
              entry,
              share ? (p.current || !entry.strokes.length ? p.photo : request.image) : undefined
            )
          } catch (e) {
            await rm(join(root, entry.key + '.png'), { force: true })
            throw Error('Model unchanged. ' + e.message)
          }
        } else if (p.mode === 'local') {
          const current = p.current && revision(p.current).design
          try {
            if (chat)
              p.messages.push({
                role: 'agent',
                intent: 'chat',
                message: discuss(p.current && revision(p.current), request)
              })
            else if (p.current && revision(p.current).kit) {
              const m = request.text.trim().match(/^(\d+(?:\.\d+)?)\s*mm(?: boards?)?$/i)
              if (!m || entry.strokes.length)
                throw Error(
                  'Enter a board thickness like “20 mm” or choose an AI connection for other changes.'
                )
              await publish(p, {
                commands: clampCommands(clampingSquare, Number(m[1])).commands,
                show_view: 'top'
              })
            } else {
              const result = plan(current, { ...request, onSolid: sourceBounds(p) })
              if (result.color) {
                result.portable = true
                result.colors = [{ body: 'Part', color: result.color }]
              }
              await publish(p, result)
            }
          } catch (e) {
            await rm(join(root, entry.key + '.png'), { force: true })
            throw e
          }
        } else p.pending = entry.key
      } else throw Error('This action is no longer available.')
      await save(next)
      return view()
    } finally {
      locked = false
    }
  }
  async function inspect(wait, sketchId) {
    const until = Date.now() + wait * 1000
    while (!active().pending && Date.now() < until) {
      try {
        await once(events, 'change', { signal: AbortSignal.timeout(Math.max(1, until - Date.now())) })
      } catch (e) {
        if (e.name !== 'AbortError') throw e
      }
    }
    const p = active()
    const v = p.current && revision(p.current)
    const key = sketchId || p.pending
    const q = key && p.messages.find((m) => m.key === key)
    if (sketchId && !q) throw Error('Sketch does not belong to this project.')
    // A photo shared with a direct profile is still private to that turn on MCP.
    const sharedWithMcp = q?.mode === 'mcp' && !!q.photoSent
    const includeSketch = q && (!p.photo || q.source || sharedWithMcp)
    const data = {
      project: p.name,
      token: state.token,
      mode: p.mode,
      request_id: p.pending,
      intent: p.pending ? p.messages.find((m) => m.key === p.pending).intent || 'build' : null,
      revision: p.current,
      importedSolid: !!p.source,
      photoAttached: sharedWithMcp,
      design: v?.design,
      colors: v?.colors,
      bodies: v?.bodies,
      history: p.messages.slice(-10).map(({ role, message, key, version, intent }) => ({
        role,
        message,
        sketch_id: key,
        version,
        intent
      })),
      sketch_id: q?.key,
      sketch_revision: q?.source,
      strokes: q?.strokes,
      camera: q?.camera
    }
    if (v) data.commands = await scriptFor(v)
    return {
      data,
      image: includeSketch ? await readFile(join(root, q.key + '.png')) : null,
      reference: sharedWithMcp && q.source ? p.photo : undefined
    }
  }
  return {
    view,
    update,
    inspect,
    token: () => state.token,
    topology: (key) => topology(dir(key)),
    measure: (key, groups) => measure(dir(key), revision(key).bodies, groups),
    file: (key, format) => {
      const v = revision(key)
      if (format === 'portable') {
        if (!v.design || active().source) throw Error('Use STEP for this model.')
        return Buffer.from(
          JSON.stringify(
            {
              design: v.design,
              colors: (v.colors || []).filter((c) => !c.face).map((c) => ({ ...c, body: 'Part' }))
            },
            null,
            2
          )
        )
      }
      if (active().source && format === 'json')
        throw Error('Use STEP or SolidCraft to include the imported geometry.')
      return exportFile(dir(key), format)
    },
    picture: (key) => {
      if (!active().messages.some((m) => m.key === key)) throw Error('Unknown sketch.')
      return readFile(join(root, key + '.png'))
    },
    snapshot: (view, key) => snapshot(dir(key), view)
  }
}
