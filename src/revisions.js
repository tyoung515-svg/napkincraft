// Older Android projects saved creation order but no branch information.
export function previous(versions, index) {
  const version = versions[index]
  if (!version) return
  if (version.parent === undefined) return versions[index - 1]
  return versions.find((v) => v.id === version.parent)
}

export function exportName(state) {
  if (!state.source) return state.name
  const number = state.versions.findIndex((v) => v.id === state.current) + 1
  return state.name + '-copy-v' + number
}
