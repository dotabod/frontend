import { setInterval as every, setTimeout as delay } from 'node:timers/promises'

// Usage: node scripts/check-old-obs.mjs <site origin> <DevTools origin> <user ID>
// Opens the pages OBS loads in the browser that OBS 28 to 30 embeds, Chromium 103. The DevTools
// origin must belong to that version, or this proves nothing.
// Each page must run without errors, then still answer after reloading itself. That is how an
// overlay recovers from a crash or a deploy, and nobody can click on a stream to help it.
const [site = 'http://127.0.0.1:8787', devtools = 'http://127.0.0.1:9223', userId = ''] =
  process.argv.slice(2)
const embeddedVersion = '103'
const answerWithinMs = 10_000
const reloads = 2

// Nothing listens on the socket address in this check, so the overlay reports that.
const expectedError = 'Connection error event fired'

/** @param {string} path - Page to open in a tab of its own. */
const openTab = async (path) => {
  const target = await fetch(`${devtools}/json/new?about:blank`).then(async (r) => await r.json())
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  const opened = Promise.withResolvers()
  socket.addEventListener('open', opened.resolve, { once: true })
  socket.addEventListener('error', opened.reject, { once: true })
  await opened.promise

  const waiting = new Map()
  const errors = new Set()
  const requested = new Set()
  let loads = 0
  let lastId = 0

  socket.addEventListener('message', ({ data }) => {
    const { id, method, params, result } = JSON.parse(data)
    waiting.get(id)?.(result)
    if (method === 'Page.loadEventFired') {
      loads += 1
    }
    if (method === 'Network.requestWillBeSent') {
      requested.add(new URL(params.request.url).pathname)
    }
    if (method === 'Runtime.exceptionThrown') {
      const { exception, text } = params.exceptionDetails
      errors.add(exception?.description ?? text)
    }
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      const [first] = params.args
      errors.add(String(first?.description ?? first?.value))
    }
  })

  /** Null when the page does not answer in time. */
  const send = async (method, params = {}) => {
    lastId += 1
    const answer = Promise.withResolvers()
    waiting.set(lastId, answer.resolve)
    socket.send(JSON.stringify({ id: lastId, method, params }))
    return await Promise.race([answer.promise, delay(answerWithinMs, null, { ref: false })])
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Page.navigate', { url: `${site}${path}` })

  return {
    close: async () => {
      socket.close()
      await fetch(`${devtools}/json/close/${target.id}`)
    },
    errors: () => [...errors].filter((error) => !error.startsWith(expectedError)),
    evaluate: async (expression) => await send('Runtime.evaluate', { expression }),
    loads: () => loads,
    requested: (prefix) => [...requested].some((url) => url.startsWith(prefix)),
  }
}

/** @param {() => boolean} condition - Checked until it holds or the time is up. */
const waitUntil = async (condition) => {
  const deadline = Date.now() + answerWithinMs
  for await (const _ of every(100)) {
    if (condition() || Date.now() > deadline) {
      break
    }
  }
  return condition()
}

/** Follows a page through its first load and every reload. Returns the first problem, or null. */
const followLoads = async (tab, load = 1) => {
  const step = load === 1 ? 'first load' : `reload ${load - 1}`
  if (!(await waitUntil(() => tab.loads() >= load))) {
    return `${step}: never finished loading`
  }
  // Give the scripts time to run, and the browser time to keep the files in its cache.
  await delay(2000)
  if ((await tab.evaluate('1')) === null) {
    return `${step}: the page is frozen`
  }
  if (load > reloads) {
    return null
  }
  await tab.evaluate('setTimeout(() => location.reload(), 100)')
  return await followLoads(tab, load + 1)
}

const checkPage = async ({ name, needs, path }) => {
  const tab = await openTab(path)
  const stopped = await followLoads(tab)
  const problems = [
    ...(stopped === null ? [] : [stopped]),
    ...needs.filter((url) => !tab.requested(url)).map((url) => `never requested ${url}`),
    ...tab.errors(),
  ]
  await tab.close()
  console.log(`${problems.length === 0 ? 'ok' : 'FAILED'} ${name}`)
  for (const problem of problems) {
    console.log(`  ${problem.slice(0, 600)}`)
  }
  return problems.length === 0
}

const version = await fetch(`${devtools}/json/version`).then(async (r) => await r.json())
if (!version.Browser.includes(`/${embeddedVersion}.`)) {
  throw new Error(`Expected Chromium ${embeddedVersion}, got ${version.Browser}`)
}
if (userId === '') {
  throw new Error('Pass the ID of a user in the database')
}

const results = await Promise.all(
  [
    { name: 'overlay', needs: ['/api/settings', '/socket.io'], path: `/overlay/${userId}` },
    { name: 'widget', needs: ['/api/settings', '/socket.io'], path: `/overlay/${userId}/widget` },
    { name: 'home', needs: [], path: '/' },
  ].map(checkPage),
)

process.exitCode = results.every(Boolean) ? 0 : 1
