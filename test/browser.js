import { chromium } from 'playwright'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { start } from './host.js'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const host = await start(14318)
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader']
})
const page = await browser.newPage({ viewport: { width: 1300, height: 800 } })
const client = new Client({ name: 'test', version: '1' })
const bridge = new Client({ name: 'bridge-test', version: '1' })
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e)
})
page.on('console', (m) => {
  if (m.type() === 'error') console.log(m.text())
})
const click = (s) => page.locator(s).click({ timeout: 5000 })
const wait = (s) => page.locator(s).waitFor({ timeout: 12000 })
const send = async (text) => {
  await page.fill('#note', text)
  await click('#build')
}
const get = async () => await (await fetch(host.url + '/api')).json()
async function stroke(tool, x, y, a, b) {
  await click('[data-tool="' + tool + '"]')
  const box = await page.locator('#ink').boundingBox()
  await page.mouse.move(box.x + x * box.width, box.y + y * box.height)
  await page.mouse.down()
  await page.mouse.move(box.x + a * box.width, box.y + b * box.height, { steps: 10 })
  await page.mouse.up()
}
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(host.url + '/mcp')))
  await bridge.connect(
    new StdioClientTransport({ command: process.execPath, args: ['stdio.js'], env: { PORT: '14318' } })
  )
  assert.equal((await bridge.listTools()).tools.length, 3)
  await page.goto(host.url)
  await wait('#versions:has-text("V1")')
  const theme = async (mode) => {
    await click('#appearance')
    await click('#menu button:has-text("' + mode + '")')
  }
  const isDark = () => page.locator('html').getAttribute('data-theme')
  const beforeTheme = (await get()).token
  await page.emulateMedia({ colorScheme: 'dark' })
  await wait('html[data-theme="dark"]')
  await page.screenshot({ animations: 'disabled', path: '/tmp/napkin-desktop-dark.png' })
  await theme('Light')
  assert.equal(await isDark(), 'light')
  await page.reload()
  await wait('#versions:has-text("V1")')
  assert.equal(await isDark(), 'light')
  await theme('System')
  assert.equal(await isDark(), 'dark')
  assert.equal((await get()).token, beforeTheme)
  await click('#markup')
  await stroke('circle', 0.34, 0.46, 0.39, 0.49)
  await click('#undo')
  await click('#redo')
  await page.fill('#note', 'What if I made it taller?')
  await page.press('#note', 'Enter')
  await wait('#thread:has-text("28 mm tall")')
  await wait('#attach:has-text("1 stroke")')
  assert.equal((await get()).versions.length, 1)
  await send('cut a 12 mm hole')
  await wait('#versions:has-text("V2")')
  const v = (await get()).versions
  assert.ok(Math.abs(v[0].bodies[0].volume_mm3 - v[1].bodies[0].volume_mm3 - Math.PI * 36 * 5) < 0.01)
  console.log('Markup cuts a measured hole', v[1].design.features[0])
  await click('#new')
  assert.equal(await page.isVisible('#thread'), false)
  await page.fill('dialog input', 'Test plate')
  await click('#ok')
  await wait('#tools')
  assert.equal(await page.innerText('#thread'), '')
  assert.deepEqual((await get()).messages, [])
  await page.fill('#note', 'Just thinking out loud.')
  await click('#send')
  await wait('#thread:has-text("I saved your idea")')
  assert.equal((await get()).current, null)
  await stroke('rect', 0.22, 0.28, 0.8, 0.71)
  await stroke('circle', 0.32, 0.43, 0.38, 0.49)
  const pencil = () => page.locator('#color span').evaluate((el) => el.style.backgroundColor)
  assert.equal(await pencil(), 'rgb(255, 255, 255)')
  await page.fill('#note', '120 x 65 x 8 mm plate')
  await theme('Light')
  assert.equal(await pencil(), 'rgb(37, 40, 59)')
  assert.equal(await page.inputValue('#note'), '120 x 65 x 8 mm plate')
  await wait('#attach:has-text("2 strokes")')
  await theme('Dark')
  await click('#build')
  await wait('#versions:has-text("V1")')
  const plate = (await get()).versions[0]
  console.log('Sketch produced', plate.design)
  assert.equal(plate.design.height, 8)
  await click('#mode')
  await click('#menu button:has-text("MCP")')
  await click('#ok')
  await wait('#mode:has-text("MCP")')
  await page.fill('#note', 'What if we add a post?')
  await click('#send')
  await wait('#pending')
  const chat = JSON.parse(
    (await client.callTool({ name: 'read_napkin', arguments: { include_image: false } })).content[0].text
  )
  assert.equal(chat.intent, 'chat')
  const replyChat = {
    name: 'reply_to_napkin',
    arguments: { token: chat.token, request_id: chat.request_id, message: 'Where would it go?' }
  }
  assert.ok(
    (await client.callTool({ ...replyChat, arguments: { ...replyChat.arguments, design: plate.design } }))
      .isError
  )
  assert.ok(!(await client.callTool(replyChat)).isError)
  await wait('#thread:has-text("Where would it go?")')
  assert.equal((await get()).versions.length, 1)
  const waiting = client.callTool({ name: 'read_napkin', arguments: { wait_seconds: 12 } })
  await click('#markup')
  await stroke('circle', 0.54, 0.5, 0.58, 0.55)
  await send('add a round post here')
  const response = await waiting
  if (response.isError) throw Error(response.content[0].text)
  const req = JSON.parse(response.content[0].text)
  assert.equal(req.intent, 'auto')
  assert.ok(req.request_id && req.strokes[0].hit)
  assert.equal(response.content[1].type, 'image')
  if (process.env.PREVIEW)
    await writeFile(process.env.PREVIEW, Buffer.from(response.content[1].data, 'base64'))
  const [x, y] = req.strokes[0].hit
  const params = {
    name: 'reply_to_napkin',
    arguments: {
      token: req.token,
      request_id: req.request_id,
      show_view: 'top',
      message: 'Added a 10 mm post.',
      design: {
        ...req.design,
        features: [
          ...req.design.features,
          { shape: 'disc', op: 'join', x, y, height: 10, width: 12, depth: 12 }
        ]
      }
    }
  }
  const reply = await bridge.callTool(params)
  if (reply.isError) throw Error(reply.content[0].text)
  assert.ok((await client.callTool(params)).isError)
  await wait('#versions:has-text("V2")')
  await wait('#view:has-text("Top")')
  const snap = await client.callTool({ name: 'view_model', arguments: { view: 'iso' } })
  assert.equal(snap.content[0].type, 'image')
  console.log('HTTP → stdio → browser revision and snapshot passed')
  const state = await get()
  for (const type of ['sc', 'stl', 'step', '3mf', 'json']) {
    const file = await fetch(host.url + '/model/' + state.current + '/' + type)
    assert.ok(file.ok && (await file.arrayBuffer()).byteLength > 100, type)
  }
  await click('#versions')
  await click('#menu button:has-text("Version 1")')
  await wait('#versions:has-text("V1")')
  assert.equal((await get()).current, plate.id)
  await page.reload()
  await wait('#versions:has-text("V1")')
  assert.equal(errors.length, 0)
  console.log('All exports, stale rejection, restore and reload passed')
} catch (e) {
  console.error(await page.locator('body').innerText())
  await page.screenshot({ animations: 'disabled', path: '/tmp/napkin-error.png' })
  throw e
} finally {
  await client.close()
  await bridge.close()
  await browser.close()
  await host.close()
}
