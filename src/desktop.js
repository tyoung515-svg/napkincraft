import { canAttach } from './providers.js'

async function read(file, photo) {
  if (photo) {
    if (file.size > 32 * 1024 * 1024) throw Error('Choose a picture up to 32 MB.')
    const bitmap = await createImageBitmap(file)
    try {
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
    } finally {
      bitmap.close()
    }
  }
  if (!file.size || file.size > 5 * 1024 * 1024) throw Error('Choose a design up to 5 MB.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Unable to open this file.'))
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.readAsDataURL(file)
  })
}

export function projectChoices(input, update, fail, icon) {
  const panel = document.createElement('div')
  panel.className = 'desktop-start'
  for (const [id, title, desc, symbol] of [
    ['photo', 'Draw on a photo', 'Choose a picture or screenshot', 'ImagePlus'],
    ['file', 'Open a design', 'Napkincraft JSON, STEP, STP or STL · 5 MB', 'FolderOpen']
  ]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'pick-' + id
    const text = document.createElement('strong'),
      detail = document.createElement('small')
    text.textContent = title
    detail.textContent = desc
    button.append(icon(symbol), text, detail)
    button.onclick = () => {
      const picker = document.createElement('input')
      picker.type = 'file'
      const photo = id === 'photo'
      picker.accept = photo ? 'image/png,image/jpeg,image/webp,image/avif' : '.json,.step,.stp,.stl'
      picker.onchange = async () => {
        const file = picker.files[0]
        if (!file) return
        const dialog = panel.closest('dialog')
        try {
          const data = await read(file, photo)
          if (!dialog?.open || !panel.isConnected) return
          dialog.close()
          await update({ action: 'import', file: { name: file.name, photo, data } })
        } catch (e) {
          if (!dialog?.open || !panel.isConnected) return
          dialog.close()
          fail(photo ? 'Could not open this image. Try a JPEG or PNG up to 32 MB.' : e.message)
        }
      }
      picker.click()
    }
    panel.append(button)
  }
  const label = document.createElement('label')
  label.textContent = 'Or start a blank sketch'
  label.append(input)
  panel.append(label)
  return panel
}

export function syncPhoto(state, profile) {
  document.querySelector('#photo-option')?.remove()
  if (!state.photo || state.pending || state.mode === 'local') return
  const row = document.createElement('label')
  row.id = 'photo-option'
  if (state.mode === 'mcp' || canAttach(profile)) {
    const box = document.createElement('input')
    box.id = 'send-photo'
    box.type = 'checkbox'
    const preview = document.createElement('img')
    preview.src = state.photo
    preview.alt = ''
    row.append(
      box,
      preview,
      (state.current ? 'Share original photo with ' : 'Share photo and marks with ') +
        (profile?.label || 'MCP')
    )
  } else row.textContent = 'Photo stays local with this connection. Only text and coordinates are shared.'
  document.querySelector('#box').before(row)
}
