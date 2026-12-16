// A repeatable, offline MCP example. All sketches, models, measurements and exports
// use the running app. The scripted replies keep recordings independent of a paid account.
import { chromium } from 'playwright'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { mkdir, writeFile } from 'node:fs/promises'
import { start } from '../test/host.js'
import { example } from '../src/design.js'
import assert from 'node:assert/strict'
const out = process.env.DEMO_DIR || 'release/demo'
await mkdir(out, { recursive: true })
delete process.env.NAPKIN_BOB_MCP
const host = await start(14367)
const size = { width: 1440, height: 810 }
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader']
})
const agent = new Client({ name: 'sample-agent', version: '0.1.0' })
const page = await browser.newPage({ viewport: size, recordVideo: { dir: out, size } }).catch(async (e) => {
  await host.close()
  await browser.close()
  throw e
})
const video = page.video()
page.setDefaultTimeout(12000)
let startTime = Date.now(),
  pos = [700, 400]
const timeline = {}
function mark(name) {
  timeline[name] = (Date.now() - startTime) / 1000
  console.log(name, timeline[name])
}
const pause = (ms) => page.waitForTimeout(ms)
const wait = (s) => page.waitForSelector(s)
async function snap(name) {
  await page.evaluate(() => (document.getElementById('pointer').hidden = true))
  await page.screenshot({ path: out + '/' + name + '.png' })
  await page.evaluate(() => (document.getElementById('pointer').hidden = false))
}
async function move(x, y, n = 16) {
  const a = pos
  for (let i = 1; i <= n; i++) {
    const f = (1 - Math.cos((i * Math.PI) / n)) / 2
    await page.mouse.move(a[0] + (x - a[0]) * f, a[1] + (y - a[1]) * f)
    await pause(14)
  }
  pos = [x, y]
}
async function click(s) {
  const el = page.locator(s).last()
  await el.waitFor({ state: 'visible' })
  const b = await el.boundingBox()
  await move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await pause(120)
  await page.mouse.up()
  await pause(170)
}
async function type(text) {
  await click('#note')
  await page.keyboard.type(text, { delay: 49 })
  await pause(640)
}
async function reply(plan) {
  const r = await agent.callTool({ name: 'read_napkin', arguments: { wait_seconds: 5 } })
  const request = JSON.parse(r.content[0].text)
  assert.ok(request.request_id)
  const res = await agent.callTool({
    name: 'reply_to_napkin',
    arguments: { request_id: request.request_id, token: request.token, ...plan(request) }
  })
  if (res.isError) throw Error(res.content[0].text)
}
try {
  await agent.connect(new StreamableHTTPClientTransport(new URL(host.url + '/mcp')))
  const get = async () => await (await fetch(host.url + '/api')).json()
  for (const action of [
    { action: 'new', name: 'Workbench tray' },
    { action: 'mode', mode: 'mcp' }
  ]) {
    const r = await fetch(host.url + '/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...action, token: (await get()).token })
    })
    assert.ok(r.ok)
  }
  await page.goto(host.url)
  await wait('#tools')
  await page.evaluate(async () => {
    await document.fonts.ready
    const cursor = document.createElement('div')
    cursor.id = 'pointer'
    cursor.style.cssText =
      'pointer-events:none;position:fixed;left:-30px;top:-30px;z-index:5000;width:16px;height:16px;border-radius:100%;border:2px solid white;background:#593cdf;box-shadow:0 0 0 6px #8066ff33,0 3px 6px #17104150;transition:box-shadow 0.12s'
    document.body.append(cursor)
    addEventListener('pointermove', (e) => {
      cursor.style.left = e.clientX - 8 + 'px'
      cursor.style.top = e.clientY - 8 + 'px'
    })
    addEventListener('pointerdown', () => (cursor.style.boxShadow = '0 0 0 14px #7354ff47'))
    addEventListener('pointerup', () => (cursor.style.boxShadow = '0 0 0 6px #8066ff33,0 3px 6px #17104150'))
  })
  await pause(600)
  const b = await page.locator('#ink').boundingBox()
  const c = b.x + b.width / 2,
    d = b.y + b.height / 2
  async function line(points) {
    await move(c + points[0][0], d + points[0][1])
    await page.mouse.down()
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i],
        [u, v] = points[i - 1],
        count = Math.ceil(Math.hypot(x - u, y - v) / 10)
      for (let j = 1; j <= count; j++) {
        const a = j / count
        pos = [c + u + (x - u) * a + 0.9 * Math.sin(a * 7), d + v + (y - v) * a + 0.65 * Math.sin(a * 9)]
        await page.mouse.move(...pos)
        await pause(9)
      }
    }
    await page.mouse.up()
    await pause(90)
  }
  mark('sketch')
  await line([
    [-254, -154],
    [-125, -157],
    [60, -152],
    [238, -156],
    [264, -153],
    [279, -137],
    [276, -26],
    [281, 127],
    [277, 145],
    [262, 157],
    [15, 153],
    [-200, 158],
    [-259, 155],
    [-275, 146],
    [-281, 119],
    [-277, 5],
    [-280, -125],
    [-271, -149],
    [-249, -157]
  ])
  await line([
    [51, -154],
    [55, -70],
    [51, 31],
    [56, 152]
  ])
  await line([
    [54, 1],
    [164, 4],
    [277, -1]
  ])
  await type('A tray for screws, nuts and washers. Round the corners.')
  await snap('01-sketch')
  await click('#build')
  await wait('#pending')
  await pause(450)
  await reply(() => ({
    message: 'How much bench space can the tray take up?',
    choices: ['180 × 112 mm', '220 × 140 mm']
  }))
  await wait('.suggestions button')
  mark('conversation')
  await pause(1250)
  await click('.suggestions button:has-text("180")')
  await pause(480)
  await click('#build')
  await wait('#pending')
  await reply(() => ({
    message:
      'Here’s a 180 × 112 mm tray with three sections. It’s 28 mm tall. Mark any changes right on the model.',
    show_view: 'iso',
    design: example
  }))
  await wait('#versions:has-text("V1")')
  await pause(350)
  mark('model')
  await move(870, 540)
  await pause(1050)
  await snap('02-model')
  await click('#view')
  await click('#menu button:has-text("Top")')
  await pause(580)
  await click('#markup')
  mark('markup')
  await click('[data-tool=circle]')
  const scale = Math.min(b.width * 0.77, b.height * 0.86) / Math.hypot(180, 112, 28)
  for (const yy of [24, -24]) {
    await move(c - 57 * scale, d - (yy + 12) * scale)
    await page.mouse.down()
    await move(c - 33 * scale, d - (yy - 12) * scale, 22)
    await page.mouse.up()
    await pause(160)
  }
  await type('Add two cups here for tiny screws. Make the tray teal.')
  await snap('03-markup')
  await click('#build')
  await wait('#pending')
  await reply((req) => {
    assert.equal(req.strokes.length, 2)
    const features = req.strokes.map((s) => ({
      shape: 'disc',
      op: 'cup',
      x: Math.round(s.hit[0]),
      y: Math.round(s.hit[1]),
      width: 32,
      depth: 32,
      height: 20,
      wall: 2
    }))
    return {
      message:
        'I added two cups with solid bottoms. Each has a 32 mm opening. The outside dimensions stayed the same.',
      design: { ...req.design, features },
      colors: [{ body: req.bodies[0].name, color: '#139695' }],
      show_view: 'iso'
    }
  })
  await wait('#versions:has-text("V2")')
  mark('revision')
  await pause(1500)
  await move(850, 600)
  await snap('04-revision')
  await pause(650)
  await click('#view')
  await click('#menu button:has-text("Top")')
  await pause(450)
  await click('#measure')
  await wait('#distance:has-text("Select a face")')
  mark('measure')
  await click('[data-pick=edge]')
  await move(c - 29 * scale, d - 24 * scale)
  await page.mouse.down()
  await pause(100)
  await page.mouse.up()
  await wait('#distance:has-text("Diameter 32 mm")')
  await move(850, 460)
  await pause(500)
  await snap('05-measure')
  await pause(850)
  await click('#end-measure')
  await click('#fit')
  await pause(650)
  mark('export')
  await click('#export')
  await pause(440)
  await snap('06-export')
  const download = page.waitForEvent('download')
  await click('#menu a:has-text("STEP")')
  await (await download).saveAs(out + '/Workbench-tray.step')
  await pause(1200)
  mark('end')
} catch (e) {
  console.error(await page.locator('body').innerText())
  await page.screenshot({ path: out + '/failure.png' })
  throw e
} finally {
  await writeFile(out + '/timeline.json', JSON.stringify(timeline))
  await page.close()
  await video.saveAs(out + '/raw.webm')
  await browser.close()
  await agent.close()
  await host.close()
}
