// Run after demo.mjs. The recording stays at its native size and playback speed.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
const dir = resolve(process.env.DEMO_DIR || 'release/demo')
const timeline = JSON.parse(readFileSync(dir + '/timeline.json'))
const data = (path, mime) => 'data:' + mime + ';base64,' + readFileSync(path).toString('base64')
const font = data(
  'node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
  'font/woff2'
)
const logo = data('public/mark.svg', 'image/svg+xml')
const shot = data(dir + '/04-revision.png', 'image/png')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
const style = `
@font-face{font-family:DM;src:url(${font})}
*{box-sizing:border-box}
body{margin:0;background:#17162b;color:white;font:28px DM}
.cover{height:100vh;display:flex;align-items:center;gap:42px;padding:0 94px;background:radial-gradient(#373451 1px, transparent 1px) 0 0/28px 28px,linear-gradient(110deg,#141328,#211d42)}
.logo{display:flex;align-items:center;gap:14px;letter-spacing:-1.4px;font-size:37px;font-weight:730}
.logo img{width:57px}
h1{font-size:87px;letter-spacing:-4.8px;line-height:1.07;margin:56px 0 30px}
em{color:#a799ff;font-style:normal}
p{color:#d6d5e8;line-height:1.48;font-size:30px;margin:0}
.info{flex:1}
.tray{width:721px;height:612px;border-radius:44px;background:#f8f9fc url(${shot}) -157px -127px/1440px 810px;box-shadow:0 32px 80px #09081c88}
footer{position:absolute;bottom:0;left:80px;right:80px;height:74px;display:flex;align-items:center;gap:18px;font-weight:570}
b{color:#b9aeff;letter-spacing:1px;font-size:23px}small{font-size:20px;margin-left:auto;color:#c8c6dc}
`
const logoText = '<div class="logo"><img src="' + logo + '">Napkincraft</div>'
async function slide(id, html) {
  await page.setContent('<style>' + style + '</style>' + html)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: dir + '/' + id + '.png' })
}
await slide(
  'start',
  '<div class="cover"><div class="info">' +
    logoText +
    '<h1>From a sketch<br>to a <em>3D model.</em></h1><p>Draw the idea. Describe the details.</p></div><div class="tray"></div></div>'
)
await slide(
  'finish',
  '<div class="cover"><div class="info">' +
    logoText +
    '<h1>You bring the idea.<br><em>We help with the CAD.</em></h1><p>Good engineering is still essential. Check fit, materials and loads before you build.</p></div></div>'
)
const cues = [
  [0, 'Start with a rough sketch.'],
  [6.3, 'Describe the tray in your own words.'],
  [timeline.conversation, 'Answer a practical question about size.'],
  [timeline.model, 'Review the first model from any angle.'],
  [timeline.markup, 'Circle the spots you want to change.'],
  [timeline.markup + 5, 'Ask for two cups and a new color.'],
  [timeline.revision, 'Inspect the new version. The original stays available.'],
  [timeline.measure, 'Select a rim to check the 32 mm opening.'],
  [timeline.export, 'Export the model for engineering review.']
]
for (const [i, [, caption]] of cues.entries())
  await slide(
    'label' + i,
    '<footer><b>0' + (i + 1) + '</b>' + caption + '<small>MCP demo · Scripted replies</small></footer>'
  )
await browser.close()
const ff = (args) =>
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { cwd: dir, stdio: 'inherit' })
const duration = Number(
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'raw.webm'], {
    cwd: dir
  })
)
const intro = 3.6,
  outro = 5.6,
  total = duration + intro + outro
const frames = (duration) => Math.round(25 * duration)
const still = (id, n) => ['-loop', '1', '-framerate', '25', '-t', String(n), '-i', id + '.png']
const sources = ['-i', 'raw.webm', ...still('start', intro), ...still('finish', outro)]
const filter = ['[0:v]pad=1600:900:80:16:color=0x17162b[framed]']
let last = 'framed'
for (const [i, [time]] of cues.entries()) {
  sources.push('-i', 'label' + i + '.png')
  const end = cues[i + 1]?.[0] ?? duration
  filter.push('[' + (i + 3) + ':v]crop=1600:74:0:826[label' + i + ']')
  filter.push(
    '[' +
      last +
      '][label' +
      i +
      "]overlay=0:826:enable='between(n," +
      frames(time) +
      ',' +
      (frames(end) - 1) +
      ")'[l" +
      i +
      ']'
  )
  last = 'l' + i
}
filter.push(
  '[1:v]format=yuv420p,setsar=1[start]',
  '[2:v]format=yuv420p,setsar=1,fade=t=out:d=0.55:st=5[end]',
  '[' + last + ']setsar=1,format=yuv420p[screen]',
  '[start][screen][end]concat=n=3:v=1:a=0[final]'
)
// Original quiet backing track made from plucked sine harmonics, no samples.
const rate = 44100,
  samples = new Float32Array(Math.ceil(total * rate)),
  tau = 2 * Math.PI
function note(start, pitch, level, decay) {
  const hz = 440 * 2 ** ((pitch - 69) / 12)
  for (let i = 0, k = Math.floor(start * rate); i < rate * decay * 6 && k < samples.length; i++, k++) {
    const t = i / rate,
      a = tau * hz * t
    samples[k] +=
      level *
      (1 - Math.exp(-t * 110)) *
      Math.exp(-t / decay) *
      (Math.sin(a) + 0.21 * Math.sin(2.003 * a) + 0.09 * Math.sin(3 * a) * Math.exp(-t * 6))
  }
}
const chords = [
  [50, 57, 61, 66, 69],
  [45, 56, 59, 64, 68],
  [47, 54, 57, 62, 66],
  [43, 54, 57, 62, 69]
]
for (let i = 0; i * 2.4 < total - 2; i++) {
  const c = chords[i % 4],
    offset = i * 2.4
  note(offset, c[0] - 12, 0.108, 0.46)
  note(offset + 1.5, c[0], 0.058, 0.24)
  for (const j of [1, 2, 3]) note(offset + 0.02 * j, c[j], 0.045, 0.58)
  for (const j of i % 2 ? [1, 3, 4] : [0, 2, 5, 7]) {
    note(offset + j * 0.3, c[[3, 2, 4, 3, 2, 4, 1, 2][j]] + 12, 0.027, 0.2)
  }
}
for (const pitch of [38, 57, 62, 66, 69]) note(total - 2.5, pitch, 0.063, 0.68)
writeFileSync(dir + '/music.f32', Buffer.from(samples.buffer))
ff([
  ...sources,
  '-f',
  'f32le',
  '-ar',
  '44100',
  '-ac',
  '1',
  '-i',
  'music.f32',
  '-filter_complex',
  filter.join(';'),
  '-map',
  '[final]',
  '-map',
  String(cues.length + 3) + ':a',
  '-af',
  'afade=t=out:st=' + (total - 1.3) + ':d=1.25',
  '-c:v',
  'libx264',
  '-threads',
  '6',
  '-preset',
  'fast',
  '-crf',
  '16',
  '-c:a',
  'aac',
  '-b:a',
  '128k',
  '-movflags',
  '+faststart',
  'Napkincraft-demo.mp4'
])
