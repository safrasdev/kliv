// The guide's tools for its headless AI run: a tiny MCP server on this Mac only, alive while one guide is, one secret each.
import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { GUIDE_TOOLS } from './guide-tools'
import type { Picture } from './guide-window'

const MOST_BYTES = 2_000_000

export type ToolResult = { text: string; picture?: Picture | null; isError?: boolean }
export type ToolCall = (name: string, args: Record<string, unknown>) => Promise<ToolResult>
export type GuideMcp = { url: string; secret: string; close: () => void }

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = []
    let size = 0
    request.on('data', (part: Buffer) => {
      size += part.length
      if (size > MOST_BYTES) {
        reject(new Error('too big'))
        request.destroy()
        return
      }
      parts.push(part)
    })
    request.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
    request.on('error', reject)
  })
}

async function answer(
  method: string,
  params: Record<string, unknown>,
  call: ToolCall
): Promise<unknown> {
  if (method === 'initialize') {
    return {
      protocolVersion: params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'kliv', version: '1' }
    }
  }
  if (method === 'tools/list') {
    return { tools: GUIDE_TOOLS }
  }
  if (method !== 'tools/call') {
    return {}
  }
  const args = (params.arguments ?? {}) as Record<string, unknown>
  const result = await call(String(params.name), args).catch((error: unknown): ToolResult => ({
    text: error instanceof Error ? error.message : 'It did not work',
    isError: true
  }))
  const content: unknown[] = [{ type: 'text', text: result.text }]
  if (result.picture) {
    content.push({ type: 'image', data: result.picture.data, mimeType: result.picture.mime })
  }
  return { content, isError: result.isError === true }
}

export async function startGuideMcp(call: ToolCall): Promise<GuideMcp> {
  const secret = randomBytes(24).toString('hex')
  // One after the other: two actions at once would fight over one window.
  let line: Promise<unknown> = Promise.resolve()
  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (request.method !== 'POST' || request.headers.authorization !== `Bearer ${secret}`) {
      response.writeHead(405).end()
      return
    }
    const message = JSON.parse(await readBody(request)) as Record<string, unknown>
    if (message.id === undefined) {
      response.writeHead(202).end()
      return
    }
    const run = (): Promise<unknown> =>
      answer(String(message.method), (message.params ?? {}) as Record<string, unknown>, call)
    const result = message.method === 'tools/call' ? (line = line.then(run, run)) : run()
    const body = JSON.stringify({ jsonrpc: '2.0', id: message.id, result: await result })
    response.writeHead(200, { 'content-type': 'application/json' }).end(body)
  }
  const server: Server = createServer((request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent) {
        response.writeHead(400)
      }
      response.end()
    })
  })
  // A yes or no can take a while.
  server.requestTimeout = 0
  server.headersTimeout = 0
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const port = address && typeof address === 'object' ? address.port : 0
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    secret,
    close: () => {
      server.close()
      server.closeAllConnections()
    }
  }
}
