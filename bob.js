import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

// Use the registered chat persona, whose id differs from the model-service slug.
export async function askBob(endpoint, prompt) {
  const client = new Client({ name: 'napkincraft', version: '0.2.0' })
  async function call(name, args = {}) {
    const reply = await client.callTool({ name, arguments: args }, undefined, { timeout: 60000 })
    const text = reply.structuredContent?.result ?? reply.content?.[0]?.text
    if (reply.isError || !text || /^\[error:/i.test(text))
      throw Error('Bob could not complete the request. ' + String(text || '').slice(0, 180))
    return text
  }
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(endpoint), {
        fetch: (url, options) =>
          fetch(url, {
            ...options,
            signal: AbortSignal.any([...(options.signal ? [options.signal] : []), AbortSignal.timeout(65000)])
          })
      })
    )
    const services = JSON.parse(await call('list_agent_services'))
    const faces = JSON.parse(await call('list_faces'))
    if (
      !services.model_faces.some(
        (f) => f.id === 'bob-ds-flash' && f.enabled && f.model === 'deepseek-v4-flash'
      ) ||
      !faces.some((f) => f.id === 'assistant' && f.preferred_backend === 'deepseek_v4_flash')
    )
      throw Error('Bob Assistant is not configured for DeepSeek V4 Flash. No alternate model was used.')
    return await call('chat_with_face', { face_id: 'assistant', message: prompt })
  } finally {
    await client.close()
  }
}
