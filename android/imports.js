import { patchColors } from '../src/colors.js'
import { validate } from './design.js'

export function projectChoices(input) {
  const panel = document.createElement('div')
  panel.className = 'phone-ai'
  panel.innerHTML = `<div class="app-choices">
    <button type="button" id="pick-camera"><strong>Take a photo</strong><small>Capture a reference to draw on</small></button>
    <button type="button" id="pick-photo"><strong>Choose a photo</strong><small>Trace a picture or screenshot</small></button>
    <button type="button" id="pick-file"><strong>Open a design</strong><small>STEP, STP, STL or Napkincraft JSON · 5 MB</small></button>
    </div><label>Or start a blank sketch</label>`
  panel.querySelector('label').append(input)
  for (const button of panel.querySelectorAll('button'))
    button.onclick = () => {
      panel.closest('dialog').close()
      window.Nap.pick(button.id.slice(5))
    }
  return panel
}

export function unpack({ name, photo, data }) {
  const title =
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[\x00-\x1f/\\]/g, ' ')
      .trim()
      .slice(0, 70) || 'Import'
  if (photo) return { title, photo: 'data:image/jpeg;base64,' + data }
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw Error('Choose a nonempty design up to 5 MB.')
  if (/\.json$/i.test(name)) {
    let file
    try {
      file = JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      throw Error('Choose a JSON design exported by Napkincraft.')
    }
    const design = validate(file?.design ?? file)
    const colors = file.colors?.length ? patchColors([], file.colors) : []
    return { title, design, colors }
  }
  if (!/\.(stl|stp|step)$/i.test(name)) throw Error('Choose a STEP, STP, STL or Napkincraft JSON file.')
  const format = /\.stl$/i.test(name) ? 'stl' : 'step'
  return { title, source: { format, blob: new Blob([bytes]) } }
}
