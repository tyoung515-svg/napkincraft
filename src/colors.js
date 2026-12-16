export const palette = [
  '#9d95eb',
  '#486be3',
  '#0c9896',
  '#4e9a53',
  '#f9c348',
  '#f47e32',
  '#d84054',
  '#e475b2',
  '#f7f7fa',
  '#888d9c',
  '#303443'
]
export function patchColors(previous, patch) {
  if (!Array.isArray(patch) || !patch.length || patch.length > 128) throw Error('Choose a part and a color.')
  let colors = [...previous]
  for (const { body, face, color } of patch) {
    if (
      typeof body !== 'string' ||
      !body ||
      body.length > 512 ||
      (face !== undefined && (typeof face !== 'string' || !face || face.length > 512)) ||
      (color !== null && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)))
    )
      throw Error('Use a body name and a six-digit hex color.')
    colors = colors.filter((c) => c.body !== body || c.face !== face)
    if (color) colors.push({ body, face, color: color.toLowerCase() })
  }
  if (colors.length > 128) throw Error('Use up to 128 color assignments.')
  return colors.sort(
    (a, b) =>
      Number(!!a.face) - Number(!!b.face) ||
      a.body.localeCompare(b.body) ||
      (a.face || '').localeCompare(b.face || '')
  )
}
export function faceColor(colors, body, face) {
  return (
    colors.find((c) => c.body === body && c.face === face)?.color ??
    colors.find((c) => c.body === body && !c.face)?.color ??
    palette[0]
  )
}
