import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { gunzipSync } from 'node:zlib'

import { encode } from 'next-auth/jwt'
import { z } from 'zod'

// Usage: node scripts/check-worker-sentry.mjs <worker origin> <port> [cron]
// With `cron`, the Worker must be fresh and its database unreachable, so its first event is a
// scheduled run that fails.
// Stands in for Sentry on localhost. The Worker must run with SENTRY_DSN pointing at this port.
// Server tracing doubled production CPU once, so ordinary requests must send nothing, while a
// server error still has to arrive, without the identity of whoever used the isolate before.
// Lines the server logged earlier in the request must stay out of the event too.
// It also checks that signed-in dashboard responses are never stored.
// Start it on a fresh Worker with NEXTAUTH_SECRET set, so the first request is a signed-in one.
const [origin = 'http://127.0.0.1:8787', port = '9321', mode = 'requests'] = process.argv.slice(2)
const itemHeader = z.object({ type: z.string() })
const probeUser = 'sentry-isolation-probe'

/** @type {string[]} */
const received = []
let identityLeaked = false
let logsAttached = false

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
      const payload = lines[index + 1] ?? ''
      identityLeaked ||= type === 'event' && payload.includes(probeUser)
      logsAttached ||= type === 'event' && payload.includes('"category":"console"')
    }
  }
}

const server = createServer((request, response) => {
  void readEnvelope(request).finally(() => {
    response.end('{}')
  })
})
server.listen(Number(port), '127.0.0.1')

/**
 * @param {string} path - Worker path to request.
 * @param {Record<string, string>} [headers] - Request headers.
 */
const get = async (path, headers) => {
  const response = await fetch(`${origin}${path}`, { headers })
  await response.arrayBuffer()
  return response.status
}

/**
 * @param {string} path - Path whose response holds the viewer's session.
 * @param {Record<string, string>} signedIn - Headers with a session cookie.
 */
const getPrivate = async (path, signedIn) => {
  const response = await fetch(`${origin}${path}`, { headers: signedIn, redirect: 'manual' })
  const body = await response.text()
  if (response.status !== 200 || !body.includes(probeUser)) {
    throw new Error(`${path} (${response.status}) does not hold the session`)
  }
  if (!(response.headers.get('cache-control') ?? '').includes('no-store')) {
    throw new Error(`${path} holds a session but may be stored`)
  }
  return body
}

/** @param {Record<string, string>} signedIn - Headers with a session cookie. */
const checkDashboardIsPrivate = async (signedIn) => {
  const html = await getPrivate('/dashboard', signedIn)
  const buildId = /"buildId":"(?<id>[^"]+)"/u.exec(html)?.groups?.id
  if (buildId === undefined) {
    throw new Error('The dashboard page has no build ID')
  }
  await getPrivate(`/_next/data/${buildId}/dashboard.json`, signedIn)
}

const assertNoLogs = () => {
  if (logsAttached) {
    throw new Error('Server log lines, which can hold user IDs, were attached to an error')
  }
}

const checkCron = async () => {
  await get('/cdn-cgi/handler/scheduled?cron=*/15+*+*+*+*')
  await delay(3000)
  if (!received.includes('event')) {
    throw new Error('A failed cron run did not reach Sentry')
  }
  assertNoLogs()
  console.log('A failed cron run reaches Sentry')
}

const checkRequests = async () => {
  const session = await encode({
    secret: process.env.NEXTAUTH_SECRET ?? '',
    token: {
      email: `${probeUser}@example.test`,
      id: probeUser,
      image: '',
      isImpersonating: false,
      locale: 'en',
      name: probeUser,
      role: 'user',
      scope: '',
      twitchId: '1',
    },
  })
  const signedIn = { cookie: `next-auth.session-token=${session}` }
  // This route attaches the user to its Sentry scope before it runs.
  if ((await get('/api/check-requires-refresh', signedIn)) !== 200) {
    throw new Error('The signed-in probe was not accepted. Is NEXTAUTH_SECRET the same?')
  }
  await checkDashboardIsPrivate(signedIn)
  await Promise.all(Array.from({ length: 12 }, async () => await get('/api/auth/session')))
  // Span batches leave about five seconds after the first span.
  await delay(7000)
  if (received.length > 0) {
    throw new Error(`Ordinary requests sent Sentry ${[...new Set(received)].join(', ')} items`)
  }

  // This route logs the failure before it reports it.
  const status = await get('/api/subscription/by-username?username=%00')
  await delay(3000)
  if (status !== 500 || !received.includes('event')) {
    throw new Error(`A server error (${status}) did not reach Sentry`)
  }
  if (identityLeaked) {
    throw new Error("One request's user was attached to another request's error")
  }
  assertNoLogs()
  if (received.some((type) => type === 'span' || type === 'transaction')) {
    throw new Error('Server tracing is on')
  }
  console.log('Worker reports errors to Sentry and sends no traces')
}

try {
  await (mode === 'cron' ? checkCron() : checkRequests())
} finally {
  server.close()
}
