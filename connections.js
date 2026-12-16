import { startLogin, completeLogin, refreshPlan, revokePlan, planModels, planAsk } from './oauth.js'
import { providers, canAttach } from './src/providers.js'
import { randomBytes, randomUUID, createCipheriv, createDecipheriv, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile, rename, unlink, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

const derive = promisify(scrypt)
const fields = z.object({
  label: z.string().trim().min(1).max(48),
  model: z.string().trim().min(1).max(140),
  base: z.string().max(512),
  key: z.string().trim().max(8192).default(''),
  password: z.string().max(512).default('')
})
const hfBase = 'https://router.huggingface.co/v1'
function clean(input) {
  const result = fields.safeParse(input)
  if (!result.success) throw Error('Enter a name, model ID and API base URL.')
  const profile = result.data
  let url
  try {
    url = new URL(profile.base)
  } catch {
    throw Error('Check the API base URL.')
  }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['https:', ...(local ? ['http:'] : [])].includes(url.protocol)
  )
    throw Error('Use HTTPS, or HTTP on localhost. Leave credentials and query parameters out of the URL.')
  if (!local && !profile.key) throw Error('An API key is required for remote connections.')
  if (profile.password && profile.password.length < 12)
    throw Error('Use a passphrase of at least 12 characters.')
  profile.base = url.href.replace(/\/+$/, '')
  return profile
}

async function request(fetcher, url, options) {
  let r
  try {
    r = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(65000) })
  } catch {
    throw Error('Could not reach the AI service. Check the endpoint and your network.')
  }
  if (!r.ok) throw Error('AI service returned HTTP ' + r.status + '. Check authorization, model and quota.')
  try {
    return await r.json()
  } catch {
    throw Error('AI service did not return JSON.')
  }
}
export async function connections(root, fetcher = fetch, port = 4318, keys) {
  const vault = new Map(),
    refreshed = new Map()
  const store = new Map(),
    flows = new Map()
  const dir = join(root, 'connections')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const file = (id) => join(dir, id + '.json')
  for (const name of await readdir(dir)) {
    if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue
    const id = name.slice(0, -5)
    const { label } = JSON.parse(await readFile(file(id), 'utf8'))
    store.set(id, { id, label, locked: true, saved: true })
  }
  function list() {
    return Array.from(store.values(), ({ id, label, model, locked, saved, kind, base, auth, models }) => ({
      account: auth?.email,
      models,
      id,
      label,
      model,
      locked,
      saved,
      kind,
      base
    }))
  }
  async function persist(profile, prior) {
    if (prior && store.get(profile.id) !== prior) throw Error('Account changed. Try again.')
    if (profile.saved) {
      const { salt, key } = vault.get(profile.id)
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      const payload = Buffer.concat([cipher.update(JSON.stringify(profile)), cipher.final()])
      const encrypted = [salt, iv, cipher.getAuthTag(), payload].map((b) => b.toString('base64'))
      const tmp = file(profile.id) + '.' + randomUUID()
      await writeFile(tmp, JSON.stringify({ label: profile.label, encrypted }), { mode: 0o600, flag: 'wx' })
      if (prior && store.get(profile.id) !== prior) {
        await unlink(tmp)
        throw Error('Account changed. Try again.')
      }
      await rename(tmp, file(profile.id))
    }
    if (prior && store.get(profile.id) !== prior) throw Error('Account changed. Try again.')
    store.set(profile.id, profile)
    return { id: profile.id }
  }
  async function save(input, kind = 'api', extra = {}) {
    const { password, ...data } = clean(input)
    const profile = { ...data, ...extra, id: randomUUID(), kind, saved: !!password }
    if (password) {
      const salt = randomBytes(16)
      vault.set(profile.id, { salt, key: await derive(password, salt, 32) })
    }
    return persist(profile)
  }
  async function callback(url) {
    const state = url.searchParams.get('state')
    const flow = Array.from(flows.values()).find((f) => state && f.state === state)
    if (
      !flow ||
      flow.started ||
      Date.now() >= flow.expires ||
      new URL(flow.redirect_uri).pathname !== url.pathname
    )
      return false
    flow.started = true
    try {
      const result = await completeLogin(fetcher, flow, url.searchParams, keys)
      const models = flow.kind === 'chatgpt' ? await planModels(fetcher, result.key) : undefined
      flow.result = { ...result, models }
      return true
    } catch {
      flow.denied = true
      return false
    }
  }
  async function current(id) {
    let p = get(id)
    if (p.locked) throw Error('Unlock this account in AI connections.')
    if (p.auth && p.auth.expires < Date.now() + 90000) {
      if (!refreshed.has(id))
        refreshed.set(
          id,
          refreshPlan(fetcher, p)
            .then((next) => persist(next, p))
            .finally(() => refreshed.delete(id))
        )
      await refreshed.get(id)
      p = get(id)
      if (p.locked) throw Error('Unlock this account in AI connections.')
    }
    return p
  }
  function get(id) {
    if (!store.has(id)) throw Error('Choose a connection in AI connections.')
    return store.get(id)
  }
  async function ask(id, prompt, image) {
    const p = await current(id)
    if (image && (!canAttach(p) || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(image)))
      throw Error('Use an image-capable API connection for this attachment.')
    if (p.auth)
      return planAsk(fetcher, p, prompt).catch((e) => {
        throw Error(
          e.message.startsWith('ChatGPT') ? e.message : 'ChatGPT could not finish the request. Try again.'
        )
      })
    const r = await request(fetcher, p.base + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(p.key ? { authorization: 'Bearer ' + p.key } : {}) },
      body: JSON.stringify({
        model: p.model,
        messages: [
          {
            role: 'user',
            content: image
              ? [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: image } }
                ]
              : prompt
          }
        ],
        stream: false
      })
    })
    const content = r.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) throw Error('The selected model returned no text.')
    return content
  }
  async function manage({ action, id, input, password }) {
    for (const [key, flow] of flows) if (Date.now() >= flow.expires) flows.delete(key)
    if (action === 'add') {
      const preset = Object.hasOwn(providers, input?.type) ? providers[input.type] : null
      if (preset?.base && preset.base !== input.base)
        throw Error('Use the provider URL or choose a custom API connection.')
      if (input?.type === 'qwen') {
        const u = new URL(input.base)
        if (
          !/^(?:[a-z0-9-]+\.[a-z0-9-]+\.maas|dashscope(?:-intl|-us)?)\.aliyuncs\.com$/.test(u.hostname) ||
          u.pathname.replace(/\/$/, '') !== '/compatible-mode/v1'
        )
          throw Error('Enter the Alibaba Cloud OpenAI-compatible workspace URL.')
      }
      return save(input, preset ? input.type : 'api')
    }
    if (action === 'login') {
      if (!['router', 'chatgpt'].includes(input?.type)) throw Error('Choose a sign-in provider.')
      const previous = id ? get(id) : undefined
      if (previous && !previous.auth) throw Error('Unlock the ChatGPT account first.')
      const gpt = input.type === 'chatgpt'
      if (previous && !gpt) throw Error('Choose the same sign-in provider.')
      const profile = clean({
        ...input,
        model: gpt ? 'pending' : input.model,
        base: gpt ? providers.openai.base : providers.openrouter.base,
        key: 'pending'
      })
      const login = await startLogin(input.type, dir, port, previous?.auth)
      const flow = randomUUID()
      const timeout = setTimeout(() => flows.delete(flow), 600000)
      timeout.unref()
      flows.set(flow, { ...login, profile, prior: previous, expires: Date.now() + 600000 })
      return { flow, link: login.link, interval: 1 }
    }
    if (action === 'finish') {
      const flow = flows.get(id)
      if (!flow?.state) throw Error('Sign-in expired. Start again.')
      if (!flow.denied && !flow.result) return { interval: 1 }
      flows.delete(id)
      if (flow.denied)
        throw Error('Sign-in failed. Check authorization and access to models, then try again.')
      const { key, auth, models } = flow.result
      const prior = flow.prior
      const model = models?.find((m) => m.id === prior?.model)?.id ?? models?.[0]?.id ?? flow.profile.model
      if (prior) return persist({ ...prior, key, auth, models, model }, prior)
      return save({ ...flow.profile, key, model }, flow.kind, { auth, models })
    }
    if (action === 'model') {
      const p = await current(id)
      if (!p.auth || !p.models.some((m) => m.id === input.model)) throw Error('Choose an available model.')
      return persist({ ...p, model: input.model }, p)
    }
    if (action === 'begin') {
      const client = (process.env.NAPKIN_HF_CLIENT_ID || input?.client || '').trim()
      if (!client || client.length > 256) throw Error('Enter the public Hugging Face OAuth client ID.')
      const profile = clean({ ...input, base: hfBase, key: 'pending' })
      const body = new URLSearchParams({ client_id: client, scope: 'inference-api' })
      const data = await request(fetcher, 'https://huggingface.co/oauth/device', { method: 'POST', body })
      if (!data.device_code || !data.user_code)
        throw Error('Check the application ID and device flow settings.')
      for (const [key, flow] of flows) if (Date.now() > flow.expires) flows.delete(key)
      const key = randomUUID(),
        interval = Math.max(5, data.interval || 5)
      flows.set(key, {
        client,
        profile,
        device: data.device_code,
        expires: Date.now() + 1000 * (data.expires_in || 600),
        interval,
        next: Date.now() + interval * 1000
      })
      const verification = new URL(data.verification_uri)
      if (verification.origin !== 'https://huggingface.co') throw Error('Invalid verification address.')
      return { flow: key, code: data.user_code, link: verification.href, interval }
    }
    if (action === 'abort') {
      flows.delete(id)
      return {}
    }
    if (action === 'poll') {
      const flow = flows.get(id)
      if (!flow?.device || Date.now() >= flow.expires) {
        flows.delete(id)
        throw Error('Sign-in expired. Start again.')
      }
      if (Date.now() < flow.next) return { interval: flow.interval }
      flow.next = Date.now() + flow.interval * 1000
      const body = new URLSearchParams({
        client_id: flow.client,
        device_code: flow.device,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
      })
      const response = await fetcher('https://huggingface.co/oauth/token', {
        method: 'POST',
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(20000)
      })
      const result = await response.json()
      if (!flows.has(id)) throw Error('Sign-in canceled.')
      if (result.error === 'slow_down') flow.interval += 5
      if (['authorization_pending', 'slow_down'].includes(result.error)) return { interval: flow.interval }
      flows.delete(id)
      if (!response.ok || !result.access_token) throw Error('Sign-in was declined or expired.')
      return save({ ...flow.profile, key: result.access_token }, 'huggingface')
    }
    const p = get(id)
    if (action === 'remove') {
      if (p.auth) await revokePlan(fetcher, p)
      vault.delete(id)
      if (p.saved) await unlink(file(id))
      store.delete(id)
    } else if (action === 'lock' && p.saved) {
      vault.delete(id)
      store.set(id, { id, label: p.label, saved: true, locked: true })
    } else if (action === 'unlock' && p.locked) {
      try {
        const { encrypted } = JSON.parse(await readFile(file(id), 'utf8'))
        const [salt, iv, tag, payload] = encrypted.map((x) => Buffer.from(x, 'base64'))
        const key = await derive(password, salt, 32)
        const cipher = createDecipheriv('aes-256-gcm', key, iv)
        cipher.setAuthTag(tag)
        const profile = JSON.parse(Buffer.concat([cipher.update(payload), cipher.final()]))
        if (profile.id !== id || profile.label !== p.label) throw Error()
        if (store.get(id) === p) {
          vault.set(id, { key, salt })
          store.set(id, profile)
        }
      } catch {
        throw Error('Cannot unlock. Check your passphrase.')
      }
    } else if (action === 'test') {
      await ask(id, 'Connection check. Reply OK.')
    } else throw Error('Unsupported account action.')
    return {}
  }
  return { list, manage, ask, get, callback }
}
