import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { jwtVerify, createRemoteJWKSet } from 'jose'
import { createParser } from 'eventsource-parser'
import { providers } from './src/providers.js'

const issuer = 'https://auth.openai.com'
const resource = providers.openai.base
const jwks = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'))
const random = () => randomBytes(32).toString('base64url')
const scopes = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const expiry = (data) => Date.now() + 1000 * (Number(data.expires_in) || 3600)
const isAllowed = (s) => s?.split(/\s+/).includes('chatgpt.tokens.use.direct')
async function hostID(dir) {
  const file = join(dir, 'host-id')
  try {
    await writeFile(file, 'urn:uuid:' + randomUUID(), { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  return (await readFile(file, 'utf8')).trim()
}
export async function startLogin(kind, dir, port, previous) {
  const gpt = kind === 'chatgpt'
  const redirect_uri = gpt
    ? 'http://127.0.0.1:' + port + '/auth/callback'
    : 'http://localhost:' + port + '/openrouter/callback'
  const link = new URL(gpt ? issuer + '/api/accounts/authorize' : 'https://openrouter.ai/auth')
  const verifier = random(),
    nonce = random(),
    state = random()
  link.search = new URLSearchParams({
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    ...(gpt
      ? {
          client_id: previous?.client || 'dynamic_agent_client',
          ...(previous ? {} : { agent_name_hint: 'Napkincraft' }),
          ext_agent_host_id: await hostID(dir),
          response_type: 'code',
          redirect_uri,
          scope: scopes,
          resource,
          nonce
        }
      : { callback_url: redirect_uri, key_label: 'Napkincraft' })
  })
  return { kind, state, nonce, verifier, redirect_uri, link: link.href, previous }
}
async function oauthJSON(fetcher, url, options) {
  const r = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw Error('Authorization failed. Start sign-in again.')
  return r.json()
}
const exchange = (fetcher, params) =>
  oauthJSON(fetcher, issuer + '/api/accounts/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ ...params, resource })
  })

export async function completeLogin(fetcher, flow, params, keys = jwks) {
  const code = params.get('code')
  if (!code || params.has('error') || params.get('state') !== flow.state)
    throw Error('Sign-in denied or expired.')
  if (flow.kind === 'router') {
    const data = await oauthJSON(fetcher, providers.openrouter.base + '/auth/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: flow.verifier, code_challenge_method: 'S256' })
    })
    if (!data.key) throw Error('No OpenRouter key received.')
    return { key: data.key }
  }
  const client = params.get('client_id') || flow.previous?.client
  if (!client || client === 'dynamic_agent_client' || (flow.previous && client !== flow.previous.client))
    throw Error('Incomplete app registration.')
  const data = await exchange(fetcher, {
    client_id: client,
    code,
    code_verifier: flow.verifier,
    redirect_uri: flow.redirect_uri,
    grant_type: 'authorization_code'
  })
  const { payload } = await jwtVerify(data.id_token, keys, {
    issuer,
    audience: client,
    requiredClaims: ['exp', 'sub', 'nonce'],
    algorithms: ['RS256', 'ES256']
  })
  if (
    payload.nonce !== flow.nonce ||
    !payload.sub ||
    (flow.previous && flow.previous.subject !== payload.sub)
  )
    throw Error('Account verification failed.')
  if (!data.access_token || !isAllowed(data.scope)) throw Error('ChatGPT plan access was not granted.')
  return {
    key: data.access_token,
    auth: {
      subject: payload.sub,
      email: payload.email,
      client,
      scope: data.scope,
      identity: data.id_token,
      refresh: data.refresh_token,
      expires: expiry(data)
    }
  }
}
export async function refreshPlan(fetcher, p) {
  if (!p.auth.refresh) throw Error('Sign in to ChatGPT again.')
  const data = await exchange(fetcher, {
    grant_type: 'refresh_token',
    client_id: p.auth.client,
    refresh_token: p.auth.refresh
  })
  if (!data.access_token || !isAllowed(data.scope ?? p.auth.scope)) throw Error('Sign in to ChatGPT again.')
  return {
    ...p,
    key: data.access_token,
    auth: {
      ...p.auth,
      scope: data.scope ?? p.auth.scope,
      expires: expiry(data),
      refresh: data.refresh_token || p.auth.refresh
    }
  }
}
export async function revokePlan(fetcher, p) {
  if (!p.auth.refresh) return
  const config = await oauthJSON(fetcher, issuer + '/.well-known/openid-configuration', {})
  const url = new URL(config.revocation_endpoint)
  if (url.origin !== issuer) throw Error('Invalid sign-out endpoint.')
  const body = new URLSearchParams({
    token: p.auth.refresh,
    token_type_hint: 'refresh_token',
    client_id: p.auth.client
  })
  const response = await fetcher(url.href, {
    method: 'POST',
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw Error('Could not revoke the ChatGPT session. Try again.')
}
export async function planModels(fetcher, key) {
  const data = await oauthJSON(fetcher, resource + '/models', { headers: { authorization: 'Bearer ' + key } })
  const available = data.models
    ?.filter((m) => m.visibility === 'list' && m.slug)
    .map((m) => ({ id: m.slug, name: m.display_name || m.slug }))
  if (!available?.length) throw Error('No models available for that ChatGPT account.')
  return available
}
export async function planAsk(fetcher, p, prompt) {
  const response = await fetcher(resource + '/responses', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + p.key,
      'content-type': 'application/json',
      accept: 'text/event-stream'
    },
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      model: p.model,
      input: [{ role: 'user', content: prompt }],
      store: false,
      stream: true
    })
  })
  if (!response.ok)
    throw Error(
      response.status === 429
        ? 'ChatGPT usage limit reached. Check Manage usage.'
        : 'ChatGPT request failed (HTTP ' + response.status + '). Check your plan or sign in again.'
    )
  let output = '',
    done = false
  const parser = createParser({
    onEvent({ data }) {
      if (data === '[DONE]') return
      const event = JSON.parse(data)
      if (event.type === 'response.output_text.delta') output += event.delta
      if (event.type === 'response.completed') {
        done = true
        if (!output)
          output =
            event.response?.output
              ?.flatMap((i) => i.content ?? [])
              .filter((c) => c.type === 'output_text')
              .map((c) => c.text)
              .join('') || ''
      }
      if (['error', 'response.failed', 'response.incomplete'].includes(event.type))
        throw Error('Incomplete reply.')
    }
  })
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    parser.feed(chunk)
    if (done) break
  }
  if (!done || !output.trim()) throw Error('ChatGPT did not finish the reply.')
  return output
}
