import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const packages = JSON.parse(readFileSync('package-lock.json')).packages
const sections = [
  'Napkincraft third-party notices\n\nDesktop packages also include Node.js and the unmodified SolidCraft CLI distribution. See the runtime and cad folders for their respective licenses and notices.'
]
for (const [dir, p] of Object.entries(packages)) {
  if (!dir || (p.dev && !/^node_modules\/(three$|lucide$|@fontsource)/.test(dir))) continue
  const license = readdirSync(dir).find((file) => /^licen[cs]e(\.|$)/i.test(file))
  if (!license) throw Error('Review license for ' + dir)
  sections.push(
    dir.split('node_modules/').at(-1) +
      ' ' +
      p.version +
      '\n\n' +
      readFileSync(dir + '/' + license, 'utf8').trim()
  )
}
writeFileSync(
  'THIRD_PARTY_NOTICES.txt',
  sections.join('\n\n' + '-'.repeat(72) + '\n\n').replace(/[ \t]+$/gm, '') + '\n'
)
writeFileSync(
  'dist/licenses.txt',
  readFileSync('LICENSE', 'utf8') + '\n' + readFileSync('THIRD_PARTY_NOTICES.txt', 'utf8')
)
