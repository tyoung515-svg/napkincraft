#!/usr/bin/env node
import { mcpGuide } from './guide.js'
// A stdio client sees the same tools and active project as HTTP clients.
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
const url = new URL('http://127.0.0.1:' + Number(process.env.PORT || 4318) + '/mcp')
const server = new Server(
  { name: 'napkincraft', version: '0.1.0' },
  { capabilities: { tools: {} }, instructions: mcpGuide }
)
async function forward(fn) {
  const client = new Client({ name: 'napkincraft-stdio', version: '0.1.0' })
  try {
    await client.connect(new StreamableHTTPClientTransport(url))
    return await fn(client)
  } finally {
    await client.close()
  }
}
server.setRequestHandler(ListToolsRequestSchema, () => forward((c) => c.listTools()))
server.setRequestHandler(CallToolRequestSchema, ({ params }) => forward((c) => c.callTool(params)))
await server.connect(new StdioServerTransport())
