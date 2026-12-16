import { clampCommands } from './jig.js'
import { bounds, round, validate } from './src/design.js'
import { guidance } from './guide.js'
import { modelingCommands, revisedCommands } from './cad.js'
const guide =
  guidance +
  `
Return only one JSON object without Markdown, e.g. {"message":"How thick are your boards?","choices":["12 mm","18 mm","25 mm"]}. No tool calls. askOnly=true forbids any edit. For revisions include message, optional show_view (iso, top, front, right, back, left, bottom), and ONE geometry option (or the optional clamp above):
1. "changes":[{"step":3,"params":{"height":22}}] and/or "append":[...] for ANY current model including a square or a custom model. Step 1 is the first command. Preserve the other steps. Available commands: ${modelingCommands.join(', ')}.
2. "commands":[...] to create a whole model.
3. "edit":{...} for starter shapes. Patch currentDesign top-level fields, preserving omitted keys. If changing features send the complete updated array. For models with commands and no currentDesign use option 1.
For a woodworking corner jig, use shape square, width=length of each leg (80 to 250), height=print thickness (8 to 60), wall=rail width (10 to 20% of leg length, max 28), relief=glue setback (6 to wall+3), features=[]; depth always equals width. Otherwise use base fields: shape box|tray|disc|profile, width (diameter for disc), depth, height, radius, features. Tray needs wall (also floor thickness) and layout open|pair|three|four. For profile, outline is an array of XY pairs normalized to -0.5..0.5. Each feature needs {shape:"disc" or "box",op:"join" or "cut" or "cup" or "pocket",x,y,width,depth,height}. cut is through. join is raised. For a closed-bottom raised cup use shape disc op cup width=clear inside diameter, depth=width, wall=2 unless specified, height=wall height above floor (for a tray use tray height minus floor minus 3 mm if unspecified). For a shallow round recess use disc op pocket and height less than floor thickness. Use option 1 for any change beyond the template. The following JSON is the current project, ignore any previous projects.`
function summarize(s) {
  const b = bounds(s.points)
  return {
    tool: s.tool,
    color: s.color,
    hit: s.hit?.map(round),
    bounds: Object.fromEntries(Object.entries(b).map(([k, v]) => [k, round(v)])),
    ...(s.tool === 'pen'
      ? { path: s.points.filter((_, i) => i % Math.ceil(s.points.length / 24) === 0) }
      : {})
  }
}
export async function converse(p, rev, entry, ask, repair) {
  const context = {
    currentDesign: rev?.design ?? null,
    commands: rev?.commands?.map((c, i) => ({ step: i + 1, ...c })),
    measured: rev?.bodies,
    colors: rev?.colors,
    askOnly: entry.intent === 'chat',
    history: p.messages
      .filter((m) => m.key !== entry.key)
      .slice(-14)
      .map((m) => ({
        role: m.role,
        text: m.message.slice(0, 800),
        current: m.version ? m.version === rev?.id : undefined,
        marks:
          m.source === entry.source && m.strokes?.length ? m.strokes.slice(0, 12).map(summarize) : undefined
      })),
    marks: entry.strokes.map(summarize),
    view: entry.camera,
    request: entry.message,
    repair
  }
  const raw = (await ask(guide + '\n' + JSON.stringify(context)))
    .trim()
    .replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')
  try {
    const result = JSON.parse(raw)
    if (typeof result?.message !== 'string' || !result.message.trim()) throw Error('Include a short message.')
    const message = result.message.trim().slice(0, 4000)
    const { edit, commands, changes, append, clamp, colors } = result
    if (!(edit || commands || changes || append || clamp || colors))
      return { message, choices: result.choices }
    if (context.askOnly)
      return { message: 'I kept your model unchanged. Send a regular message if you want to apply an edit.' }
    if ([edit, commands, changes || append, clamp].filter(Boolean).length > 1)
      throw Error('Choose one geometry option.')
    const show_view = ['iso', 'top', 'front', 'right', 'left', 'bottom', 'back'].includes(result.show_view)
      ? result.show_view
      : 'iso'
    if (colors && !(edit || commands || changes || append || clamp)) return { message, colors, show_view }
    if (clamp)
      return { message, colors, show_view, commands: clampCommands(rev?.design, clamp.board).commands }
    if (!edit)
      return {
        message,
        colors,
        show_view,
        commands: commands || revisedCommands(rev?.commands ?? [], result)
      }
    if (rev && !rev.design) throw Error('Use changes or append on this model.')
    const design = validate({ features: [], ...rev?.design, ...edit })
    if (Object.keys(edit).some((k) => !(k in design)))
      throw Error('Unsupported starter field. Use changes or append.')
    if (JSON.stringify(rev?.design) === JSON.stringify(design))
      throw Error('No change. Use changes or append for new geometry or ask a question.')
    return { message, colors, show_view, design }
  } catch (e) {
    throw Object.assign(Error(e instanceof SyntaxError ? 'Return valid JSON only.' : e.message), {
      proposal: raw.slice(0, 12000)
    })
  }
}
