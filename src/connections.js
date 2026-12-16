import { providers } from './providers.js'
// Keys and passphrases only travel in POST bodies to the same loopback origin.
export function openConnections(state, update, fetchOk) {
  const dialog = document.createElement('dialog')
  dialog.className = 'accounts'
  dialog.innerHTML = `
    <div class="row"><h2>AI connections</h2><div class="fill"></div><button id="dismiss" title="Close">✕</button></div>
    <div id="profiles"></div>
    <form autocomplete="off">
      <label>Connect with<select name="type"><option value="api">API key · OpenAI compatible</option><option value="chatgpt">Sign in with ChatGPT</option><option value="router">Sign in with OpenRouter</option><optgroup label="Provider API key">${Object.entries(
        providers
      )
        .map(([id, p]) => `<option value="${id}">${p.label}</option>`)
        .join(
          ''
        )}</optgroup><option value="local">Local model · OpenAI compatible</option><option value="hf">Link Hugging Face account</option></select></label>
      <small id="sign-info" hidden></small>
      <label>Connection name<input name="label" maxlength="48" placeholder="My assistant" required></label>
      <label>Model ID<input name="model" maxlength="140" placeholder="Model name from your provider" required></label>
      <label>API base URL<input type="url" name="base" required placeholder="https://your-provider.example/v1"></label>
      <label>API key<input type="password" name="key" autocomplete="new-password" required placeholder="Paste your own key"></label>
      <label hidden>Public OAuth client ID<input name="client" placeholder="Hugging Face device flow app"></label>
      <div id="hf-info" hidden>Allow inference access on Hugging Face. Your provider may charge for model calls.</div>
      <label class="row"><input name="remember" type="checkbox"> Remember with a passphrase</label>
      <label hidden>Passphrase<input type="password" name="password" autocomplete="new-password" minlength="12" placeholder="At least 12 characters"></label>
      <small>Session connections clear when the server stops. Saved credentials stay encrypted on this computer. The selected model receives recent chat, modeling steps, measurements and sketch coordinates.</small>
      <button class="solid" id="save-ai">Add connection</button>
    </form>
    <div id="device" hidden><p class="hf-prompt">Enter this code on Hugging Face</p><code></code><a target="_blank" rel="noopener noreferrer" class="solid">Continue to Hugging Face ↗</a><p>Waiting for approval…</p><button id="abort-link">Cancel sign-in</button></div>
    <div role="status" id="account-status"></div>`
  document.body.append(dialog)
  const find = (s) => dialog.querySelector(s)
  const form = find('form'),
    fields = form.elements
  const status = find('#account-status')
  let timer,
    flow,
    working = false
  const call = async (data) => {
    const r = await (
      await fetchOk('/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, token: state.token })
      })
    ).json()
    state.connections = r.connections
    return r
  }
  dialog.onclose = () => {
    clearTimeout(timer)
    if (flow) call({ action: 'abort', id: flow }).catch(() => {})
    form.reset()
    dialog.remove()
  }
  find('#dismiss').onclick = () => dialog.close()
  function configure() {
    const hf = fields.type.value === 'hf',
      local = fields.type.value === 'local',
      gpt = fields.type.value === 'chatgpt',
      router = fields.type.value === 'router',
      browser = gpt || router
    const preset = providers[fields.type.value]
    fields.base.readOnly = !!preset?.base
    fields.base.placeholder = preset?.urlHint || 'https://your-provider.example/v1'
    fields.model.placeholder =
      preset?.hint || (router ? providers.openrouter.hint : 'Model name from your provider')
    find('#sign-info').hidden = !browser && fields.type.value !== 'qwen'
    find('#sign-info').textContent = gpt
      ? 'Eligible requests use your ChatGPT plan. Choose a model after signing in.'
      : router
        ? 'Approve a new OpenRouter key in your browser. You can set a credit limit there.'
        : 'Paste the compatible-mode base URL for your Alibaba Cloud region and workspace.'
    for (const [name, visible] of Object.entries({
      model: !gpt,
      base: !hf && !browser,
      key: !hf && !browser,
      client: hf && !state.hfConfigured,
      password: fields.remember.checked
    })) {
      const field = fields.namedItem(name)
      field.parentElement.hidden = !visible
      field.disabled = !visible
      field.required = visible && !(name === 'key' && local)
    }
    find('#hf-info').hidden = !hf
    fields.key.placeholder = local ? 'Optional on localhost' : 'Paste your own key'
    find('#save-ai').textContent = gpt
      ? 'Continue with ChatGPT'
      : router
        ? 'Continue with OpenRouter'
        : hf
          ? 'Link account'
          : 'Add connection'
  }
  fields.type.onchange = () => {
    const type = fields.type.value
    fields.base.value = type === 'local' ? 'http://127.0.0.1:11434/v1' : providers[type]?.base || ''
    fields.label.value =
      providers[type]?.label ||
      { chatgpt: 'ChatGPT', router: 'OpenRouter', hf: 'Hugging Face', local: 'Local model' }[type] ||
      ''
    fields.model.value = ''
    fields.key.value = ''
    configure()
  }
  fields.remember.onchange = configure
  function button(text, fn) {
    const b = document.createElement('button')
    b.textContent = text
    b.onclick = () => run(fn)
    return b
  }
  function profiles() {
    const root = find('#profiles')
    root.replaceChildren()
    for (const a of state.connections) {
      const mode = 'ai:' + a.id,
        active = state.mode === mode
      const card = document.createElement('section')
      const name = document.createElement('strong')
      name.textContent = a.label + (active ? ' · Selected' : '') + (a.locked ? ' · Locked' : '')
      const info = document.createElement('small')
      info.textContent = a.locked
        ? 'Unlock with your saved passphrase'
        : a.model + ' · ' + new URL(a.base).host + (a.saved ? ' · Saved' : ' · Session')
      const controls = document.createElement('div')
      controls.className = 'row'
      if (a.kind === 'chatgpt') {
        info.textContent = (a.account || a.label) + ' · Using ChatGPT plan'
        const models = document.createElement('select')
        models.setAttribute('aria-label', 'ChatGPT model')
        for (const m of a.models) models.add(new Option(m.name, m.id, false, m.id === a.model))
        models.onchange = () =>
          run(async () => {
            await call({ action: 'model', id: a.id, input: { model: models.value } })
            profiles()
            if (active) await update()
          })
        info.append(models)
        controls.append(button('Reconnect', async () => begin({ type: 'chatgpt', label: a.label }, a.id)))
      }
      if (a.locked) {
        const input = document.createElement('input')
        input.type = 'password'
        input.placeholder = 'Passphrase'
        controls.append(
          input,
          button('Unlock', async () => {
            await call({ action: 'unlock', id: a.id, password: input.value })
            profiles()
          })
        )
      } else {
        controls.append(
          button('Use', async () => {
            dialog.close()
            await update({ action: 'mode', mode })
          })
        )
        controls.append(
          button('Test', async () => {
            status.textContent = 'Sending a small test prompt…'
            await call({ action: 'test', id: a.id })
            status.textContent = 'Model replied successfully.'
          })
        )
        if (a.saved)
          controls.append(
            button('Lock', async () => {
              await call({ action: 'lock', id: a.id })
              if (active) await update({ action: 'mode', mode: 'local' })
              profiles()
            })
          )
      }
      controls.append(
        button('Remove', async () => {
          if (
            !confirm(
              a.kind === 'chatgpt'
                ? 'Revoke this ChatGPT session and remove it from Napkincraft?'
                : 'Remove this local connection? Revoke any keys separately at the provider.'
            )
          )
            return
          await call({ action: 'remove', id: a.id })
          if (active) await update({ action: 'mode', mode: 'local' })
          profiles()
        })
      )
      card.append(name, info, controls)
      root.append(card)
    }
  }
  async function run(task) {
    if (working) return
    working = true
    status.textContent = ''
    try {
      await task()
    } catch (e) {
      form.hidden = false
      find('#device').hidden = true
      status.textContent = e.message
    } finally {
      working = false
    }
  }
  function added(gpt) {
    flow = null
    form.reset()
    form.hidden = false
    find('#device').hidden = true
    configure()
    profiles()
    status.textContent = 'Connected. Select Use to chat with this model.'
    dialog.scrollTop = 0
    if (gpt && !localStorage.getItem('napkin-welcome')) {
      const welcome = document.createElement('dialog')
      welcome.innerHTML =
        '<h2>You’re using your ChatGPT plan</h2><p>Eligible requests use your plan. <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage ↗</a></p><button class="solid">Got it</button>'
      dialog.append(welcome)
      welcome.querySelector('button').onclick = () => welcome.close()
      welcome.onclose = () => welcome.remove()
      welcome.showModal()
      localStorage.setItem('napkin-welcome', '1')
    }
  }
  function poll(interval, type) {
    timer = setTimeout(
      () =>
        run(async () => {
          const r = await call({ action: type === 'hf' ? 'poll' : 'finish', id: flow })
          if (!dialog.open) return
          if (r.id) added(type === 'chatgpt')
          else poll(r.interval, type)
        }),
      interval * 1000
    )
  }
  find('#abort-link').onclick = async () => {
    clearTimeout(timer)
    const id = flow
    flow = null
    find('#device').hidden = true
    form.hidden = false
    configure()
    if (id) await call({ action: 'abort', id }).catch(() => {})
  }
  async function begin(input, id) {
    const hf = input.type === 'hf',
      gpt = input.type === 'chatgpt',
      browser = gpt || input.type === 'router'
    const r = await call({ action: hf ? 'begin' : browser ? 'login' : 'add', input, id })
    if (!hf && !browser) return added()
    flow = r.flow
    if (!dialog.open) return call({ action: 'abort', id: flow })
    form.reset()
    form.hidden = true
    find('#device').hidden = false
    find('#device code').hidden = find('.hf-prompt').hidden = !hf
    find('#device code').textContent = r.code || ''
    const link = find('#device a')
    link.href = r.link
    link.textContent =
      (gpt ? 'Continue with ChatGPT' : hf ? 'Continue to Hugging Face' : 'Continue to OpenRouter') + ' ↗'
    if (browser) link.click()
    poll(r.interval, input.type)
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    run(() => begin(Object.fromEntries(new FormData(form))))
  }
  configure()
  profiles()
  dialog.showModal()
}
