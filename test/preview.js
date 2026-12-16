import { chromium } from 'playwright'
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader']
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (m) => console.log(m.text()))
page.on('pageerror', console.error)
await page.goto('http://127.0.0.1:4318')
await page.waitForTimeout(2100)
await page.screenshot({ path: '/tmp/napkin.png' })
await browser.close()
