// Run before the first paint, including in the offline Android WebView.
;(() => {
  const root = document.documentElement
  const system = matchMedia('(prefers-color-scheme: dark)')
  const key = 'napkincraft-theme'
  function apply() {
    const mode = root.dataset.appearance
    const dark = mode === 'system' ? (window.Nap?.systemDark?.() ?? system.matches) : mode === 'dark'
    root.dataset.theme = dark ? 'dark' : 'light'
    root.style.colorScheme = root.dataset.theme
    window.Nap?.setDark?.(dark)
    document.dispatchEvent(new Event('appearancechange'))
  }
  function choose(mode, save = true) {
    root.dataset.appearance = ['light', 'dark'].includes(mode) ? mode : 'system'
    if (save) {
      try {
        if (window.Nap?.saveAppearance) window.Nap.saveAppearance(root.dataset.appearance)
        else localStorage.setItem(key, root.dataset.appearance)
      } catch {
        // The active tab can still switch themes when storage is disabled.
      }
    }
    apply()
  }
  let saved
  try {
    saved = window.Nap?.appearance?.() ?? localStorage.getItem(key)
  } catch {
    // Follow the device until an explicit choice.
  }
  choose(saved, false)
  window.napTheme = choose
  system.addEventListener('change', apply)
  window.addEventListener('systemthemechange', apply)
  window.addEventListener('storage', (e) => {
    if (e.key === key) choose(e.newValue, false)
  })
})()
