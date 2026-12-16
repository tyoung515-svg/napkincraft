import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { generateKeyPair, SignJWT } from 'jose'
import { connections } from '../connections.js'
import { providers } from '../src/providers.js'
async function dir(t) {
  const root = await mkdtemp(join(tmpdir(), 'napkin-auth-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  return root
}
const digest = (s) => createHash('sha256').update(s).digest('base64url')
test('OpenRouter exchanges once with PKCE, rejects invalid state and cancellation, keeps keys private', async (t) => {
  let auth
  const a = await connections(await dir(t), async (url, opts) => {
    assert.equal(opts.redirect, 'error')
    if (url.endsWith('/auth/keys')) {
      const data = JSON.parse(opts.body)
      assert.equal(data.code, 'demo')
      assert.equal(digest(data.code_verifier), auth.get('code_challenge'))
      return Response.json({ key: 'sample-secret' })
    }
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(opts.headers.authorization, 'Bearer sample-secret')
    return Response.json({ choices: [{ message: { content: 'ok' } }] })
  })
  const login = () => a.manage({ action: 'login', input: { type: 'router', label: 'OR', model: 'mock' } })
  const { link, flow } = await login()
  auth = new URL(link).searchParams
  const callback = new URL(auth.get('callback_url'))
  callback.searchParams.set('code', 'demo')
  assert.equal(await a.callback(callback), false)
  callback.searchParams.set('state', auth.get('state'))
  assert.ok(await a.callback(callback))
  assert.equal(await a.callback(callback), false)
  const { id } = await a.manage({ action: 'finish', id: flow })
  assert.equal(await a.ask(id, 'hello'), 'ok')
  assert.ok(!JSON.stringify(a.list()).includes('sample-secret'))
  const again = await login()
  await a.manage({ action: 'abort', id: again.flow })
  callback.searchParams.set('state', new URL(again.link).searchParams.get('state'))
  assert.equal(await a.callback(callback), false)
})
test('ChatGPT checks signed identity, nonce and plan grant, streams the chosen model and rotates encrypted credentials', async (t) => {
  const root = await dir(t)
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  let auth,
    refreshes = 0,
    scenario = '',
    revoked = false
  async function mock(url, { body, headers }) {
    if (url.endsWith('/oauth/token')) {
      assert.equal(body.get('client_id'), 'oaiapp_mock')
      assert.equal(body.get('resource'), 'https://api.openai.com/v1')
      if (body.get('grant_type') === 'refresh_token') {
        refreshes++
        assert.equal(body.get('refresh_token'), 'private-refresh')
        return Response.json({ access_token: 'next-access', refresh_token: 'next-refresh', expires_in: 3600 })
      }
      assert.equal(body.get('redirect_uri'), auth.get('redirect_uri'))
      assert.equal(digest(body.get('code_verifier')), auth.get('code_challenge'))
      const id_token = await new SignJWT({
        nonce: scenario === 'wrong' ? 'invalid' : auth.get('nonce'),
        email: 'example@example.invalid'
      })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer('https://auth.openai.com')
        .setSubject('mock-user')
        .setAudience('oaiapp_mock')
        .setExpirationTime('10m')
        .sign(privateKey)
      return Response.json({
        access_token: 'private-access',
        refresh_token: 'private-refresh',
        scope: scenario === 'missing' ? 'openid' : auth.get('scope'),
        expires_in: 2,
        id_token
      })
    }
    if (url.endsWith('/models'))
      return Response.json({ models: ['mock-a', 'mock-b'].map((slug) => ({ visibility: 'list', slug })) })
    if (url.endsWith('/openid-configuration'))
      return Response.json({ revocation_endpoint: 'https://auth.openai.com/revoke' })
    if (url.endsWith('/revoke')) {
      assert.equal(body.get('token'), 'next-refresh')
      revoked = true
      return new Response('')
    }
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(headers.authorization, 'Bearer next-access')
    const data = JSON.parse(body)
    assert.equal(data.stream, true)
    assert.equal(data.store, false)
    assert.equal(data.model, 'mock-b')
    return new Response(
      'data: {"type":"response.output_text.delta","delta":"ok"}\n\ndata: {"type":"response.completed"}\n\n'
    )
  }
  const a = await connections(root, mock, 4321, publicKey)
  const password = 'private-passphrase'
  const login = async () => {
    const { link, flow } = await a.manage({
      action: 'login',
      input: { type: 'chatgpt', label: 'ChatGPT', password }
    })
    auth = new URL(link).searchParams
    assert.equal(auth.get('client_id'), 'dynamic_agent_client')
    const callback = new URL(auth.get('redirect_uri'))
    callback.search = new URLSearchParams({
      code: 'mock',
      state: auth.get('state'),
      client_id: 'oaiapp_mock'
    })
    assert.equal(await a.callback(callback), scenario === '')
    return a.manage({ action: 'finish', id: flow })
  }
  scenario = 'wrong'
  await assert.rejects(login)
  const host = auth.get('ext_agent_host_id')
  scenario = 'missing'
  await assert.rejects(login)
  scenario = ''
  const { id } = await login()
  assert.equal(auth.get('ext_agent_host_id'), host)
  assert.equal(a.list()[0].models.length, 2)
  await a.manage({ action: 'model', id, input: { model: 'mock-b' } })
  assert.equal(refreshes, 1)
  const data = JSON.stringify(a.list()) + (await readFile(join(root, 'connections', id + '.json'), 'utf8'))
  assert.ok(!/private-access|next-access|private-refresh|next-refresh|private-passphrase/.test(data))
  const b = await connections(root, mock)
  await b.manage({ action: 'unlock', id, password })
  assert.equal(await b.ask(id, 'hello'), 'ok')
  await b.manage({ action: 'remove', id })
  assert.ok(revoked)
})
test('Vendor presets pin endpoints without making paid requests', async (t) => {
  const a = await connections(await dir(t))
  for (const [type, p] of Object.entries(providers)) {
    const input = {
      type,
      base: p.base || 'https://workspace.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1',
      label: p.label,
      model: 'mock',
      key: 'dummy'
    }
    await a.manage({ action: 'add', input })
    await assert.rejects(a.manage({ action: 'add', input: { ...input, base: 'https://example.invalid' } }))
  }
  assert.equal(a.list().length, Object.keys(providers).length)
})
