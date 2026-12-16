import { readFileSync } from 'node:fs'
import { modeling } from './src/modeling.js'
export const guidance =
  readFileSync(new URL('./docs/agent-guide.md', import.meta.url), 'utf8') +
  '\nPortable single-part designs (native commands remain available for multi-part and custom models)\n' +
  modeling
export const mcpGuide =
  guidance +
  `
Call read_napkin before replying. Only answer a pending request_id. Use reply_to_napkin with the current token and request_id. For intent chat send a message alone. For auto and build use a message, optionally with a complete design, commands, or changes and/or append. If rejected, correct the error and retry the open request. Check view_model after an edit. During an interactive session read_napkin again with wait_seconds to pick up the next answer or markup. Stop on cancellation or when the session ends.`
