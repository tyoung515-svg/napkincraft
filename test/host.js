import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { join } from 'node:path'

export async function start(port) {
  const data = await mkdtemp(join(tmpdir(), 'napkin-test-'))
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, NAPKIN_DATA: data, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('Test server exited')
    })
  ])
  const url = 'http://127.0.0.1:' + port
  return {
    url,
    data,
    async close() {
      child.kill()
      await once(child, 'exit')
      await rm(data, { recursive: true, force: true })
    }
  }
}
