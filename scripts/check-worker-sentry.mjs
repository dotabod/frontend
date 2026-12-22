import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { gunzipSync } from 'node:zlib'

import { z } from 'zod'

// Usage: node scripts/check-worker-sentry.mjs <worker origin> <port>
// Stands in for Sentry on localhost. The Worker must run with SENTRY_DSN pointing at this port.
// Server tracing doubled production CPU once, so ordinary requests must send nothing, while a
// server error still has to arrive.
const [origin = 'http://127.0.0.1:8787', port = '9321'] = process.argv.slice(2)
const itemHeader = z.object({ type: z.string() })

/** @type {string[]} */
const received = []

/** @param {string} line - One line of a Sentry envelope. */
const itemType = (line) => {
  try {
    return itemHeader.safeParse(JSON.parse(line)).data?.type ?? null
  } catch {
    return null
  }
}

/** @param {import('node:http').IncomingMessage} request - Envelope sent by the Worker. */
const readEnvelope = async (request) => {
  const chunks = []
  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk))
  }
  const body = Buffer.concat(chunks)
  const text = request.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body
  // Line 1 is the envelope header. Item headers and payloads alternate after it.
  const lines = text.toString('utf-8').split('\n')
  for (let index = 1; index < lines.length; index += 2) {
    const type = itemType(lines[index])
    if (type !== null) {
      received.push(type)
    }
  }
}

const server = createServer((request, response) => {
  void readEnvelope(request).finally(() => {
    response.end('{}')
  })
})
server.listen(Number(port), '127.0.0.1')

/** @param {string} path - Worker path to request. */
const get = async (path) => {
  const response = await fetch(`${origin}${path}`)
  await response.arrayBuffer()
  return response.status
}

try {
  for (let count = 0; count < 12; count += 1) {
    // oxlint-disable-next-line no-await-in-loop -- Warm requests, one at a time.
    await get('/api/auth/session')
  }
  // Span batches leave about five seconds after the first span.
  await delay(7000)
  if (received.length > 0) {
    throw new Error(`Ordinary requests sent Sentry ${[...new Set(received)].join(', ')} items`)
  }

  const status = await get('/api/settings?id=%00')
  await delay(3000)
  if (status !== 500 || !received.includes('event')) {
    throw new Error(`A server error (${status}) did not reach Sentry`)
  }
  if (received.some((type) => type === 'span' || type === 'transaction')) {
    throw new Error('Server tracing is on')
  }
  console.log('Worker reports errors to Sentry and sends no traces')
} finally {
  server.close()
}
