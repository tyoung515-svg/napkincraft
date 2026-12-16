import { mcpGuide } from './guide.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
const text = (data) => ({ type: 'text', text: JSON.stringify(data) })
const image = (png) => ({ type: 'image', mimeType: 'image/png', data: png.toString('base64') })
const view = z.enum(['iso', 'top', 'front', 'right', 'back', 'left', 'bottom'])
export function createMcp(ws) {
  const server = new McpServer(
    { name: 'napkincraft', version: '0.1.6' },
    {
      instructions: mcpGuide
    }
  )
  server.registerTool(
    'read_napkin',
    {
      description:
        'Read the active project, conversation, current design and pending PNG with markup. Use hit, normal and surfacePoints for marks on a face. Legacy points are XY mm (arbitrary units on blank paper), pixels are image coordinates. Use wait_seconds for the next request. No request_id means nothing to answer.',
      inputSchema: {
        sketch_id: z
          .string()
          .optional()
          .describe('Reopen an earlier sketch from history instead of the pending PNG.'),
        wait_seconds: z.number().int().min(0).max(45).default(0),
        include_image: z.boolean().default(true)
      }
    },
    async ({ wait_seconds, include_image, sketch_id }) => {
      const result = await ws.inspect(sketch_id ? 0 : wait_seconds, sketch_id)
      return {
        content: [
          text(result.data),
          ...(include_image && result.image ? [image(result.image)] : []),
          ...(include_image && result.reference
            ? [{ type: 'image', mimeType: 'image/jpeg', data: result.reference.split(',')[1] }]
            : [])
        ]
      }
    }
  )
  server.registerTool(
    'view_model',
    {
      description: 'Render the current SolidCraft revision as a PNG.',
      inputSchema: { view: view.default('iso') }
    },
    async ({ view }) => ({ content: [image(await ws.snapshot(view))] })
  )
  const steps = z
    .array(z.object({ command: z.string(), params: z.record(z.string(), z.unknown()).default({}) }))
    .min(1)
    .max(150)
  server.registerTool(
    'reply_to_napkin',
    {
      description:
        'Ask one plain-language question with optional choices or revise in mm. Patch any model with changes (one-based step, partial params) and/or append new modeling steps, including separate parts. Reuse the latest token and request_id. For chat or clarification omit geometry. Only auto or build requests permit geometry. Use design (origin at bottom center, disc width is diameter, profile outline coordinates normalized -0.5 to 0.5, cut goes through, disc op cup makes a raised closed-bottom cup with width as inner diameter and wall default 2, disc op pocket is a blind cut of depth height), OR commands (complete SolidCraft CLI modeling script, no file operations). A failed build leaves the request open.',
      inputSchema: {
        show_view: view.default('iso').describe('View to return to the pad for the next markup.'),
        token: z.string(),
        request_id: z.string(),
        message: z.string().trim().min(1).max(4000),
        design: z
          .object({
            shape: z.enum(['disc', 'box', 'profile', 'tray', 'square', 'revolve', 'loft', 'sphere']),
            width: z.number().optional(),
            depth: z.number().optional(),
            height: z.number().optional(),
            radius: z.number().optional(),
            wall: z.number().optional(),
            relief: z.number().optional(),
            layout: z.enum(['open', 'pair', 'three', 'four']).optional(),
            outline: z
              .array(z.tuple([z.number(), z.number()]))
              .max(64)
              .optional(),
            profile: z
              .array(z.tuple([z.number(), z.number()]))
              .max(64)
              .optional(),
            sections: z.array(z.record(z.string(), z.unknown())).max(8).optional(),
            ruled: z.boolean().optional(),
            angle: z.number().optional(),
            features: z.array(z.record(z.string(), z.unknown())).max(20).default([]),
            ops: z
              .array(z.record(z.string(), z.unknown()))
              .max(32)
              .optional()
              .describe('Ordered portable operations defined in the modeling guide.')
          })
          .strict()
          .optional(),
        colors: z
          .array(
            z.object({
              body: z.string(),
              face: z.string().optional(),
              color: z
                .string()
                .regex(/^#[0-9a-fA-F]{6}$/)
                .nullable()
            })
          )
          .min(1)
          .max(128)
          .optional()
          .describe('Patch body colors. Use an exact body name and #rrggbb, or null for default.'),
        clamp: z
          .object({ board: z.number().min(12).max(25) })
          .optional()
          .describe('Add screw clamps to the original 120 mm square for the given board thickness.'),
        choices: z.array(z.string().trim().min(1).max(80)).max(3).optional(),
        changes: z
          .array(z.object({ step: z.number().int().min(1), params: z.record(z.string(), z.unknown()) }))
          .min(1)
          .max(150)
          .optional(),
        append: steps.optional(),
        commands: steps.optional()
      }
    },
    async ({ request_id, commands, design, ...args }) => {
      if (commands && design) throw Error('Choose design or commands.')
      const p = await ws.update({ ...args, commands, design, key: request_id, action: 'reply' })
      return {
        content: [
          text({
            accepted: true,
            revision: p.current,
            bodies: p.versions.find((v) => v.id === p.current)?.bodies
          })
        ]
      }
    }
  )
  return server
}
export async function handleMcp(ws, req, res, body) {
  const server = createMcp(ws)
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true
  })
  res.once('close', () => {
    transport.close()
    server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res, body)
}
