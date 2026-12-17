import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { start } from './host.js'
const model = createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const payload = JSON.parse(Buffer.concat(chunks))
  const prompt = payload.messages[0].content
  const context = prompt.startsWith('Connection check') ? null : JSON.parse(prompt.split('\n').at(-1))
  const result = !context
    ? 'OK'
    : JSON.stringify(
        context.request === 'Add a screw clamp'
          ? { message: 'How thick are your boards?', choices: ['18 mm', '20 mm'] }
          : context.request === '18 mm'
            ? { message: 'Here is your clamp', clamp: { board: 18 } }
            : { message: 'Height changed to 20 mm.', edit: { height: 20 } }
      )
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ choices: [{ message: { content: result } }] }))
})
model.listen(0, '127.0.0.1')
await once(model, 'listening')
const host = await start(14328)
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] })
const page = await b.newPage({ viewport: { width: 1366, height: 820 } })
page.setDefaultTimeout(8000)
page.on('pageerror', console.error)
const click = (s) => page.click(s)
try {
  await page.goto(host.url)
  await click('#project')
  await click('#menu button:has-text("New glue-up jig")')
  await page.waitForSelector('#project:has-text("glue-up")')
  await click('#connections')
  await page.fill('input[name=label]', 'My model')
  await page.fill('input[name=model]', 'mock')
  await page.fill('input[name=base]', 'http://127.0.0.1:' + model.address().port + '/v1')
  await page.fill('input[name=key]', 'dummy-only')
  await click('#save-ai')
  await page.waitForSelector('#profiles button')
  await click('#profiles button:has-text("Test")')
  await page.waitForSelector('#account-status:has-text("successfully")')
  await page.screenshot({ path: '/tmp/napkin-connections.png' })
  await click('#profiles button:has-text("Use")')
  await page.waitForSelector('#mode:has-text("My model")')
  await page.fill('#note', 'Make it 20 mm thick')
  await page.press('#note', 'Enter')
  await page.waitForSelector('#versions:has-text("V2")')
  const p = await (await fetch(host.url + '/api')).json()
  assert.equal(p.versions.at(-1).design.height, 20)
  assert.equal(p.versions.at(-1).design.shape, 'square')
  assert.ok(!JSON.stringify(p).includes('dummy-only'))
  assert.equal(p.bobAvailable, false)
  await click('#versions')
  await click('#menu button:has-text("Version 1")')
  await page.waitForSelector('#versions:has-text("V1")')
  await page.fill('#note', 'Add a screw clamp')
  await page.press('#note', 'Enter')
  await click('.suggestions button:has-text("18 mm")')
  assert.equal(await page.inputValue('#note'), '18 mm')
  assert.equal(await page.innerText('#versions'), 'V1')
  await page.press('#note', 'Enter')
  await page.waitForSelector('#versions:has-text("V3")')
  await page.waitForSelector('.measured:has-text("182 × 182 × 32 mm")')
  const kit = await page.getByText('Print kit · base, pads & instructions').getAttribute('href')
  assert.ok((await fetch(host.url + kit)).ok)
  await click('#export')
  await page.waitForSelector('#menu a:has-text("Print kit")')
  await click('#step-back')
  await page.waitForSelector('#versions:has-text("V1")')
  assert.equal(await page.isVisible('#step-back'), false)
  assert.equal(await page.isVisible('#parts'), false)
  await click('#versions')
  await page.waitForSelector('#menu button:has-text("Version 3 · from V1")')
  await click('#menu button:has-text("Version 2")')
  await page.waitForSelector('#versions:has-text("V2")')
  console.log(
    'Verified interactive clarification, quick reply, multi-part model, measured size and print kit'
  )
  console.log('Added, tested and used a private API profile to edit the jig')
} catch (e) {
  console.log(await page.locator('body').innerText())
  throw e
} finally {
  model.close()
  await b.close()
  await host.close()
}
