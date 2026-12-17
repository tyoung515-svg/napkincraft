import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { start } from './host.js'
import { sampleMug } from '../src/planner.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
const host = await start(14681)
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader']
})
const page = await browser.newPage({ viewport: { width: 1300, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(15000)
const client = new Client({ name: 'transfer-test', version: '1' })
const get = async () => (await fetch(host.url + '/api')).json()
const click = (s) => page.locator(s).first().click()
const wait = (s) => page.locator(s).first().waitFor()
const capture = (name) => page.screenshot({ path: '/tmp/napkin-' + name + '.png' })
async function choose(kind, file) {
  await click('#new')
  await wait('#pick-' + kind)
  if (kind === 'file') await capture('desktop-import')
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('#pick-' + kind)])
  await picker.setFiles(file)
}
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(host.url + '/mcp')))
  await page.goto(host.url)
  await wait('#versions:has-text("V1")')
  await click('#project')
  await click('#menu button:has-text("Credits and licenses")')
  await click('.credits summary')
  await wait('.credits pre:has-text("Three.js")')
  await click('#ok')
  await choose('file', {
    name: 'Plate.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ shape: 'box', width: 60, depth: 50, height: 40, features: [] }))
  })
  await wait('.measured:has-text("60 × 50 × 40 mm")')
  const plate = await get()
  const buffer = Buffer.from(await (await fetch(host.url + '/model/' + plate.current + '/stl')).arrayBuffer())
  const stl = { name: 'Plate.STL', mimeType: 'model/stl', buffer }
  await choose('file', stl)
  await wait('#dialog:has-text("original STL")')
  await capture('stl-copy')
  await click('#ok')
  await click('#view')
  await click('#menu button:has-text("Top")')
  await click('#markup')
  await click('[data-tool=circle]')
  const pad = await page.locator('#ink').boundingBox()
  const x = pad.x + pad.width / 2,
    y = pad.y + pad.height / 2
  await page.mouse.move(x - 20, y - 20)
  await page.mouse.down()
  await page.mouse.move(x + 20, y + 20)
  await page.mouse.up()
  await page.fill('#note', '8 mm hole')
  await click('#build')
  await wait('#versions:has-text("V2")')
  await click('#export')
  const [copy] = await Promise.all([page.waitForEvent('download'), click('#menu a:has-text("STL")')])
  assert.equal(copy.suggestedFilename(), 'Plate-copy-v2.stl')
  assert.notDeepEqual(await readFile(await copy.path()), buffer)
  await click('#step-back')
  await wait('#versions:has-text("V1")')
  await click('#versions')
  await wait('#menu:has-text("Imported copy")')
  await capture('history')
  await page.keyboard.press('Escape')
  await choose('file', stl)
  await wait('.measured:has-text("60 × 50 × 40 mm")')
  await page.locator('#loading').waitFor({ state: 'hidden' })
  assert.equal(await page.isVisible('#dialog'), false)
  await choose('file', {
    name: 'Upright.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ design: sampleMug, colors: [{ body: 'Part', color: '#f5bb20' }] }))
  })
  await wait('.measured:has-text("118 × 84 × 90 mm")')
  await click('#view')
  await click('#menu button:has-text("Front")')
  await wait('#view:has-text("Front")')
  await capture('desktop-mug')
  await click('#export')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    click('#menu a:has-text("Napkincraft")')
  ])
  assert.equal(download.suggestedFilename(), 'Upright.napkin.json')
  assert.deepEqual(JSON.parse(await readFile(await download.path())).design, sampleMug)
  await page.fill('#note', 'move handle to right')
  await click('#build')
  await wait('#versions:has-text("V2")')
  const next = await get()
  assert.equal(next.versions.at(-1).design.ops[0].side, 'right')
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await choose('photo', 'public/examples/Glue-up.png')
  await wait('#attach:has-text("Photo")')
  await click('#mode')
  await click('#menu button:has-text("MCP")')
  await click('#ok')
  await wait('#send-photo')
  assert.ok(!(await page.innerText('.foot')).includes('can edit'))
  await click('#photo-ruler')
  await wait('#ruler-result:has-text("Tap one end")')
  const ruler = await page.locator('#ruler-image').boundingBox()
  const point = (x, y) => page.mouse.click(ruler.x + x, ruler.y + y)
  await page.fill('#known-mm', '50')
  await point(30, 30)
  await point(130, 30)
  await point(50, 80)
  await point(110, 160)
  await wait('#ruler-result:has-text("≈ 50 mm")')
  await click('#ruler-use')
  assert.match(await page.inputValue('#note'), /Photo estimate ≈ 50 mm/)
  assert.equal(await page.isChecked('#send-photo'), false)
  const rect = await page.locator('#ink').boundingBox()
  await click('[data-tool=circle]')
  await page.mouse.move(rect.x + rect.width * 0.27, rect.y + rect.height * 0.28)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width * 0.32, rect.y + rect.height * 0.33, { steps: 8 })
  await page.mouse.up()
  await wait('#attach:has-text("1 stroke")')
  await page.fill('#note', 'Can you add a hole at the circle?')
  await click('#send-photo')
  await capture('desktop-photo')
  await click('#build')
  await wait('#pending')
  const call = await client.callTool({ name: 'read_napkin', arguments: {} })
  assert.equal(call.content[1].mimeType, 'image/png')
  const { token, request_id, photoAttached } = JSON.parse(call.content[0].text)
  assert.equal(photoAttached, true)
  const reply = await client.callTool({
    name: 'reply_to_napkin',
    arguments: { token, request_id, message: 'Made a test mug', design: sampleMug }
  })
  assert.ok(!reply.isError, reply.content[0].text)
  await wait('.measured:has-text("118 × 84 × 90 mm")')
  assert.equal(await page.isChecked('#send-photo'), false)
  await click('#project')
  await click('#menu button:has-text("Trace photo again")')
  await wait('#attach:has-text("Photo")')
  await page.reload()
  await wait('#send-photo')
  assert.equal(await page.isChecked('#send-photo'), false)
  await page.fill('#note', 'Keep photo local')
  await click('#send')
  await wait('#pending')
  const unshared = await client.callTool({ name: 'read_napkin', arguments: {} })
  assert.equal(unshared.content.length, 1)
  assert.deepEqual(errors, [])
  console.log(
    'Native mug, portable JSON download and edit, photo picker, markup, MCP vision/ops and per-message consent passed'
  )
} catch (e) {
  console.log(await page.locator('#error').innerText(), errors)
  await capture('desktop-failure')
  throw e
} finally {
  await client.close()
  await browser.close()
  await host.close()
}
