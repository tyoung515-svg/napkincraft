// Run against the built phone UI. Fake only the Android save and provider bridge.
import { chromium } from 'playwright'
import { sampleMug } from './plan.js'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('.', import.meta.url))
const server = await preview({
  root,
  configFile: false,
  build: { outDir: 'build/site' },
  preview: { host: '127.0.0.1', port: 14419, strictPort: true }
})
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader']
})
const page = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(9000)
await page.addInitScript(() => {
  window.sent = []
  window.Nap = {
    takeReply() {
      const raw = window.incoming
      window.incoming = ''
      return raw
    },
    pick() {
      window.receiveNapkinFile()
    },
    takeImport() {
      const data = window.nextImport
      window.nextImport = ''
      return data
    },
    share(app, prompt, image) {
      window.shared = { app, prompt, image }
    },
    pasteReply() {
      window.receiveNapkinReply()
    },
    save(name, bytes) {
      window.saved = { name, bytes }
    },
    chat(id, url, key, body) {
      window.sent.push({ url, key, body })
      const content = JSON.parse(body).messages[1].content
      const input = JSON.parse(Array.isArray(content) ? content[0].text : content)
      const reply = window.testReply ?? {
        message: 'Test revision',
        design: input.design
          ? { ...input.design, height: 31 }
          : { shape: 'disc', width: 80, height: 90, features: [] },
        color: '#008866'
      }
      window[id](JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }), '')
    }
  }
})
const tap = (s) => page.locator(s).first().click()
const expect = async (s, text) => page.locator(s).filter({ hasText: text }).first().waitFor()
try {
  await page.goto('http://127.0.0.1:14419')
  await expect('#project', 'Workbench tray')
  await tap('#appearance')
  await tap('#menu button:has-text("Dark")')
  await page.reload()
  await expect('#project', 'Workbench tray')
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark')
  await tap('#project')
  await tap('#menu button:has-text("Parts & features")')
  await expect('.part-info', '180 × 112 × 28 mm')
  await tap('#ok')
  await tap('#new')
  assert.equal(await page.isVisible('#thread'), false)
  await tap('#close')
  await expect('#thread', 'pinching')
  await tap('#new')
  await page.fill('#details input', 'Bracket')
  await tap('#ok')
  await expect('#project', 'Bracket')
  assert.equal(await page.innerText('#thread'), '')
  await tap('[data-tool=rect]')
  const box = await page.locator('#ink').boundingBox()
  const session = await page.context().newCDPSession(page)
  const drag = async (x, y, u, v) => {
    for (const [type, pts] of [
      ['touchStart', [{ x, y }]],
      ['touchMove', [{ x: u, y: v }]],
      ['touchEnd', []]
    ])
      await session.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  }
  await drag(55, box.y + 110, 335, box.y + 250)
  await expect('#attach', '1 stroke')
  await page.setViewportSize({ width: 390, height: 505 })
  await page.fill('#note', '80 mm wide')
  await tap('#build')
  await expect('.measured', '80 × ')
  const size = await page.locator('.measured').innerText()
  assert.ok(Math.abs(parseFloat(size.split(' × ')[1]) - 40) < 0.1, size)
  await page.setViewportSize({ width: 390, height: 800 })
  await tap('#paint')
  await tap('#paint-swatches button:nth-child(3)')
  await tap('#paint-save')
  await expect('#versions', 'V2')
  await tap('#connections')
  await tap('#api-settings')
  await page.fill('#ai-model', 'test-model')
  await page.fill('#ai-key', 'test-secret')
  await tap('#ok')
  await expect('#mode', 'OpenRouter')
  await page.fill('#note', 'What would you suggest?')
  await tap('#send')
  await expect('#thread', 'Test revision')
  await expect('#thread', 'OpenRouter')
  assert.equal(await page.innerText('#versions'), 'V2')
  await page.fill('#note', 'Make it taller')
  await tap('#build')
  await expect('#versions', 'V3')
  await expect('.measured', ' × 31 mm')
  const sent = await page.evaluate(() => window.sent)
  assert.equal(sent.length, 2)
  assert.equal(sent[0].key, 'test-secret')
  assert.ok(!sent[1].body.includes('test-secret'))
  await tap('#export')
  await tap('#menu button:has-text("STEP")')
  await page.waitForFunction(() => window.saved?.name === 'Bracket.step')
  assert.ok(await page.evaluate(() => atob(window.saved.bytes).includes('ISO-10303-21')))
  await page.reload()
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await expect('#mode', 'Local')
  await expect('#versions', 'V3')
  await tap('#versions')
  await tap('#menu button:has-text("Version 1")')
  await expect('#versions', 'V1')
  await tap('#expand-chat')
  await tap('#expand-chat')
  await page.setViewportSize({ width: 1180, height: 760 })
  const label = await page.locator('#connections span').boundingBox()
  const button = await page.locator('#connections').boundingBox()
  assert.ok(label.x >= button.x && label.x + label.width <= button.x + button.width, 'tablet AI label fits its button')
  await page.setViewportSize({ width: 800, height: 380 })
  await tap('#measure')
  await expect('#distance', 'Select a face')
  await tap('#end-measure')
  await page.setViewportSize({ width: 390, height: 800 })
  await tap('#connections')
  await tap('#use-claude')
  await expect('#mode', 'Claude')
  await page.fill('#note', 'make it 16 mm tall')
  await tap('#build')
  await expect('#exchange', 'Work with Claude')
  await tap('#share-app')
  const share = await page.evaluate(() => window.shared)
  assert.equal(share.app, 'claude')
  assert.ok(!share.prompt.includes('test-secret'))
  const requestId = share.prompt.match(/"requestId":"([a-f0-9]+)"/)[1]
  const design = { shape: 'box', width: 80, depth: 40, height: 16, features: [] }
  const answer = JSON.stringify({ requestId, message: 'Here is your plate.', design })
  await page.reload()
  await expect('#exchange', 'Work with Claude')
  await page.fill('#exchange textarea', 'https://example.org/share')
  await expect('#review', 'link')
  await page.fill('#exchange textarea', answer.replace(requestId, 'wrong'))
  await expect('#review', 'different request')
  assert.ok(await page.isDisabled('#apply-reply'))
  await page.evaluate((raw) => {
    window.incoming = raw
    window.receiveNapkinReply()
  }, answer)
  await expect('#review', '80 × 40 × 16 mm')
  assert.equal(await page.innerText('#versions'), 'V1')
  await tap('#apply-reply')
  await expect('#versions', 'V4')
  await tap('#step-back')
  await expect('#versions', 'V1')
  await tap('#versions')
  await tap('#menu button:has-text("Version 4 · from V1")')
  await expect('.measured', '80 × 40 × 16 mm')
  await tap('#mode')
  await tap('#menu button:has-text("Gemini")')
  await expect('#mode', 'Gemini')
  await page.fill('#note', 'how high?')
  await tap('#send')
  await expect('#exchange', 'Ask Gemini')
  await tap('#share-app')
  const second = await page.evaluate(() => window.shared)
  assert.equal(second.app, 'gemini')
  const code = second.prompt.match(/"requestId":"([a-f0-9]+)"/)[1]
  await page.evaluate(
    (raw) => {
      window.incoming = raw
    },
    JSON.stringify({ requestId: code, message: '16 mm high', design: { ...design, height: 45 } })
  )
  await tap('#paste-reply')
  await expect('#review', 'No model changes')
  await tap('#apply-reply')
  await expect('#thread', '16 mm high')
  assert.equal(await page.innerText('#versions'), 'V4')
  await page.fill('#note', 'keep my draft')
  await tap('#build')
  await tap('#stop-share')
  await page.locator('#exchange').waitFor({ state: 'detached' })
  assert.equal(await page.inputValue('#note'), 'keep my draft')
  console.log(
    'Claude and Gemini app selection, prompt, share back, stale ID, link, approval, restart, paste, Ask only and cancel passed'
  )
  await page.fill('#note', '')
  const pick = async (name, data, photo = false) => {
    await page.evaluate(
      (file) => {
        window.nextImport = JSON.stringify(file)
      },
      { name, data, photo }
    )
    await tap('#new')
    await tap(photo ? '#pick-photo' : '#pick-file')
  }
  const photo = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 480
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#50bcae'
    ctx.fillRect(0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg').split(',')[1]
  })
  await pick('Template.jpg', photo, true)
  await expect('#project', 'Template')
  await expect('#attach', 'Photo')
  const hasPhoto = () =>
    page.waitForFunction(() => {
      const c = document.querySelector('#ink')
      const p = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data
      return p[1] > 175 && p[2] > 160 && p[0] < 100 && p[3] === 255
    })
  await hasPhoto()
  await tap('#photo-ruler')
  await expect('#ruler-result', 'Tap one end')
  const image = await page.locator('#ruler-image').boundingBox()
  const mark = (x, y) => page.touchscreen.tap(image.x + x, image.y + y)
  await mark(30, 50)
  await mark(230, 50)
  await page.fill('#known-mm', '0')
  assert.ok(await page.isDisabled('#ruler-use'))
  await page.fill('#known-mm', '80')
  await mark(30, 130)
  await mark(130, 130)
  await expect('#ruler-result', '≈ 40 mm')
  await expect('#ruler-lock', 'Unlock point')
  const dragEnd = () => drag(image.x + 130, image.y + 130, image.x + 155, image.y + 130)
  await dragEnd()
  await expect('#ruler-result', '≈ 40 mm')
  await tap('#ruler-lock')
  await expect('#ruler-lock', 'Lock point')
  await dragEnd()
  await tap('#ruler-lock')
  await expect('#ruler-result', '≈ 50 mm')
  await tap('#ruler-undo')
  assert.ok(await page.isDisabled('#ruler-use'))
  await mark(180, 130)
  await expect('#ruler-result', '≈ 60 mm')
  await tap('#ruler-full')
  await page.waitForFunction(() => document.querySelector('#ruler-stage').clientHeight === innerHeight)
  const two = (x, y) => [
    { x, y: 400 },
    { x: y, y: 400 }
  ]
  for (const [type, touchPoints] of [
    ['touchStart', two(130, 260)],
    ['touchMove', two(50, 340)],
    ['touchEnd', []]
  ])
    await session.send('Input.dispatchTouchEvent', { type, touchPoints })
  await page.waitForFunction(() => document.querySelector('#ruler-image').clientWidth > innerWidth)
  await drag(150, 300, 205, 340)
  await expect('#ruler-result', '≈ 60 mm')
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect('#ruler-result', '≈ 60 mm')
  await tap('#ruler-fit')
  await page.screenshot({ path: '/tmp/napkin-tablet-ruler.png' })
  await page.evaluate(() => window.backToPad())
  await expect('#ruler-full', 'Full screen')
  await page.setViewportSize({ width: 800, height: 380 })
  await page.screenshot({ path: '/tmp/napkin-landscape-ruler.png' })
  await page.setViewportSize({ width: 390, height: 800 })
  await expect('#ruler-result', '≈ 60 mm')
  await page.screenshot({ path: '/tmp/napkin-phone-ruler.png' })
  await tap('#ruler-use')
  assert.match(await page.inputValue('#note'), /Photo estimate ≈ 60 mm/)
  assert.equal(await page.innerText('#attach'), 'Photo')
  await page.fill('#note', '')
  await tap('[data-tool=rect]')
  await drag(60, box.y + 110, 310, box.y + 235)
  await expect('#attach', '1 stroke')
  await tap('#undo')
  await hasPhoto()
  await tap('#redo')
  await page.fill('#note', '80 mm wide')
  await tap('#build')
  await expect('#exchange', 'Work with Gemini')
  await tap('#share-app')
  const unmarked = await page.evaluate(() => window.shared)
  assert.equal(unmarked.image, '')
  assert.ok(!unmarked.prompt.includes(photo))
  await tap('#include-photo')
  await tap('#share-app')
  assert.ok(
    await page.evaluate(() => window.shared.image.startsWith('/9j/') && window.shared.image.length > 500)
  )
  await tap('#stop-share')
  await page.locator('#exchange').waitFor({ state: 'detached' })
  await tap('#mode')
  await tap('#menu button:has-text("Local tools")')
  await expect('#mode', 'Local')
  await tap('#build')
  await expect('.measured', '80 × 40')
  await tap('#project')
  await tap('#menu button:has-text("Trace photo again")')
  await hasPhoto()
  await page.reload()
  await expect('#project', 'Template')
  await hasPhoto()
  await pick('bad.json', btoa('broken'))
  await expect('#error', 'JSON')
  assert.equal(await page.innerText('#project'), 'Template')
  await pick('Saved.json', btoa(JSON.stringify({ design, colors: [{ body: 'Part', color: '#334455' }] })))
  await expect('#project', 'Saved')
  await expect('.measured', '80 × 40 × 16 mm')
  await tap('#export')
  await tap('#menu button:has-text("STEP")')
  await page.waitForFunction(() => window.saved?.name === 'Saved.step')
  await pick('Existing.stp', await page.evaluate(() => window.saved.bytes))
  await expect('#project', 'Existing')
  await expect('#versions', 'V1')
  await page.fill('#note', 'center hole 8 mm')
  await tap('#build')
  await expect('#versions', 'V2')
  await page.reload()
  await expect('#versions', 'V2')
  await tap('#measure')
  await expect('#distance', 'Select a face')
  await tap('#end-measure')
  await tap('#export')
  assert.equal(await page.locator('#menu button:has-text("JSON")').count(), 0)
  await tap('#menu button:has-text("STL")')
  await page.waitForFunction(() => window.saved?.name === 'Existing-copy-v2.stl')
  await pick('Mesh.stl', await page.evaluate(() => window.saved.bytes))
  await expect('#project', 'Mesh')
  await expect('#dialog', 'original STL')
  await page.screenshot({ path: root + 'build/import-copy.png' })
  await tap('#ok')
  await expect('#versions', 'V1')
  await tap('#export')
  await tap('#menu button:has-text("STL")')
  await page.waitForFunction(() => window.saved?.name === 'Mesh-copy-v1.stl')
  await pick('Second.stl', await page.evaluate(() => window.saved.bytes))
  await expect('#project', 'Second')
  await page.locator('#loading').waitFor({ state: 'hidden' })
  assert.equal(await page.isVisible('#dialog'), false)
  console.log(
    'Photo undo, opt-in image sharing, trace to model, reload, broken import, JSON, STEP edit, measurement and STL roundtrip passed'
  )
  await pick('Cup.jpg', photo, true)
  await expect('#project', 'Cup')
  await hasPhoto()
  await tap('#connections')
  await tap('#api-settings')
  await page.selectOption('#details select', 'deepseek')
  await page.fill('#ai-model', 'deepseek-flash')
  await page.fill('#ai-key', 'fake-key')
  await tap('#ok')
  await expect('#photo-option', 'Send photo and any marks')
  const deepSeek = async (attach, button = '#send') => {
    assert.equal(await page.isChecked('#send-photo'), false)
    if (attach) await tap('#send-photo')
    await page.fill('#note', 'Draw this coffee cup, 80 mm wide and 90 mm tall.')
    await tap(button)
    await page.waitForFunction(() => !document.querySelector('#note').readOnly)
    const call = await page.evaluate(() => window.sent.at(-1))
    assert.equal(call.url, 'https://api.deepseek.com/chat/completions')
    const body = JSON.parse(call.body)
    assert.equal(body.model, 'deepseek-flash')
    assert.ok(body.messages[0].content.includes('op:"handle"'))
    assert.ok(!call.body.includes('fake-key'))
    assert.equal(await page.isChecked('#send-photo'), false)
    const content = body.messages[1].content
    if (attach) {
      assert.deepEqual(
        content.map((p) => p.type),
        ['text', 'image_url']
      )
      assert.ok(!content[0].text.includes('data:image'))
      assert.ok(content[1].image_url.url.startsWith('data:image/jpeg;base64,'))
      await expect('.photo-receipt', 'Photo sent to DeepSeek')
      return content[1].image_url.url
    }
    assert.equal(typeof content, 'string')
    assert.ok(!call.body.includes('data:image'))
    return JSON.parse(content)
  }
  const original = 'data:image/jpeg;base64,' + photo
  assert.equal((await deepSeek(false)).marks.length, 0)
  await expect('.photo-receipt', 'Image kept on phone')
  assert.equal(await deepSeek(true), original)
  await tap('[data-tool=rect]')
  await drag(60, box.y + 110, 310, box.y + 235)
  await expect('#attach', '1 stroke')
  assert.equal((await deepSeek(false)).marks.length, 1)
  assert.notEqual(await deepSeek(true, '#build'), original)
  await expect('#versions', 'V1')
  await expect('#photo-option', 'Send original photo')
  assert.equal(await deepSeek(true), original)
  await deepSeek(false)
  await page.evaluate((design) => {
    window.testReply = { message: 'Moved the handle upright.', design, color: '#f5bb20' }
  }, sampleMug)
  await page.fill('#note', 'Replace the side tube with an upright left handle.')
  await tap('#build')
  await expect('#versions', 'V2')
  await expect('.measured', '118 × 84 × 90 mm')
  await page.evaluate(() => {
    window.testReply.design.ops[0].z = 999
  })
  await page.fill('#note', 'Move handle off part')
  await tap('#build')
  await expect('#error', 'Both handle ends')
  assert.equal(await page.innerText('#versions'), 'V2')
  await page.reload()
  await expect('#mode', 'Local')
  assert.equal(await page.locator('#send-photo').count(), 0)
  console.log(
    'Mock DeepSeek original photo, markup, text only, per-send consent, no image history leak and reuse from V1 passed'
  )
  await tap('#project')
  await tap('#menu button:has-text("Credits and licenses")')
  await tap('.credits summary')
  await expect('.credits pre', 'GNU LESSER GENERAL PUBLIC LICENSE')
  await tap('#ok')
  await tap('#project')
  await tap('#menu button:has-text("New example mug")')
  await expect('#project', 'Upright mug')
  await expect('.measured', '118 × 84 × 90 mm')
  await tap('#view')
  await tap('#menu button:has-text("Front")')
  await expect('#view', 'Front')
  await page.screenshot({ path: root + 'build/mug.png' })
  await tap('#export')
  await tap('#menu button:has-text("JSON")')
  await page.waitForFunction(() => window.saved?.name === 'Upright mug.json')
  const mugJSON = await page.evaluate(() => JSON.parse(atob(window.saved.bytes)))
  assert.equal(mugJSON.design.ops[0].side, 'left')
  await page.fill('#note', 'move handle to right')
  await tap('#build')
  await expect('#versions', 'V2')
  await page.reload()
  await expect('#versions', 'V2')
  await tap('#project')
  await tap('#menu button:has-text("Parts & features")')
  await expect('.part-info', 'Handle · right')
  await page.screenshot({ path: root + 'build/part-info.png' })
  await tap('#ok')
  await tap('#versions')
  await page.screenshot({ path: root + 'build/mug-versions.png' })
  await tap('#menu button:has-text("Version 1")')
  await expect('#versions', 'V1')
  await expect('.measured', '118 × 84 × 90 mm')
  const block = { shape: 'box', width: 60, depth: 50, height: 40, features: [] }
  await pick('Drill.json', btoa(JSON.stringify({ design: block })))
  await expect('#project', 'Drill')
  await tap('#view')
  await tap('#menu button:has-text("Right")')
  await expect('#view', 'Right')
  await tap('#markup')
  await tap('[data-tool=circle]')
  const r = await page.locator('#ink').boundingBox()
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2
  await drag(x - 16, y - 16, x + 16, y + 16)
  await expect('#attach', '1 stroke')
  await page.fill('#note', '8 mm hole')
  await tap('#build')
  await expect('#versions', 'V2')
  await tap('#export')
  await tap('#menu button:has-text("JSON")')
  await page.waitForFunction(() => window.saved?.name === 'Drill.json')
  const drill = await page.evaluate(() => JSON.parse(atob(window.saved.bytes)).design.ops[0])
  assert.deepEqual(drill.axis, [1, 0, 0])
  assert.ok(Math.abs(drill.at[0] - 30) < 0.1)
  assert.equal(drill.through, true)
  console.log(
    'Upright mug, local handle edit, JSON export, restore and touch drilling from the Right view passed'
  )
  assert.deepEqual(errors, [])
  console.log('Touch drawing, keyboard resize, color, mock AI, ask-only, STEP, reload and restore passed')
} catch (e) {
  console.error(errors, await page.locator('#error').innerText())
  await page.screenshot({ path: root + 'build/failure.png' })
  throw e
} finally {
  await browser.close()
  await server.close()
}
