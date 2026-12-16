import { build } from 'vite'
import { fileURLToPath } from 'node:url'
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises'
const root = fileURLToPath(new URL('../', import.meta.url))
await build({
  root,
  configFile: false,
  publicDir: false,
  resolve: { alias: [{ find: /^\.\/platform\.js$/, replacement: root + 'android/platform.js' }] },
  worker: { format: 'es' },
  build: { target: 'es2022', outDir: 'android/build/site', emptyOutDir: true, chunkSizeWarningLimit: 700 }
})
await copyFile(root + 'public/mark.svg', root + 'android/build/site/mark.svg')

// Collect the phone bundle's own dependencies even when built without a desktop pack.
const site = root + 'android/build/site/'
await copyFile(root + 'public/theme.js', site + 'theme.js')
const read = (name) => readFile(root + name, 'utf8')
const sections = [await read('android/NOTICES.txt')]
for (const [prefix, shared] of [
  ['', true],
  ['android/', false]
]) {
  const { packages } = JSON.parse(await read(prefix + 'package-lock.json'))
  for (const [dir, pkg] of Object.entries(packages)) {
    if (!dir || dir.startsWith('node_modules/@types/')) continue
    if (shared && !/^node_modules\/(three$|lucide$|@fontsource)/.test(dir)) continue
    const license = (await readdir(root + prefix + dir)).find((name) => /^licen[cs]e(\.|$)/i.test(name))
    if (!license) throw Error('Missing license for ' + dir)
    sections.push(
      dir.slice('node_modules/'.length) +
        ' ' +
        pkg.version +
        '\n\n' +
        (await read(prefix + dir + '/' + license))
    )
  }
}
for (const name of (await readdir(root + 'android/licenses')).sort()) {
  sections.push(name + '\n\n' + (await read('android/licenses/' + name)))
}
const notices = sections.join('\n' + '-'.repeat(72) + '\n')
await writeFile(site + 'THIRD_PARTY_NOTICES.txt', notices)
await writeFile(site + 'licenses.txt', (await read('LICENSE')) + '\n' + notices)
await copyFile(root + 'LICENSE', site + 'LICENSE')
await copyFile(root + 'android/NOTICES.txt', site + 'NOTICES.txt')
await copyFile(root + 'android/node_modules/replicad-opencascadejs/LICENSE', site + 'LGPL-2.1.txt')
