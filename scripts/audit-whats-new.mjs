import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { z } from 'zod'

/**
 * @param {string} name - CLI flag without its leading dashes.
 * @param {string} fallback - Configured value when the flag is absent.
 */
const option = function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? fallback : process.argv[index + 1]
}

const baseUrl = option(
  'base-url',
  process.env.FRONTEND_BASE_URL ?? 'http://127.0.0.1:3100',
).replace(/\/$/u, '')
const cdpUrl = option('cdp-url', process.env.FRONTEND_CDP_URL ?? 'http://127.0.0.1:9223').replace(
  /\/$/u,
  '',
)
const axeScriptPath = option('axe-script', process.env.FRONTEND_AXE_SCRIPT ?? '')
const outputDir = path.resolve(
  option('output-dir', process.env.FRONTEND_OUTPUT_DIR ?? 'artifacts/whats-new'),
)

await fs.mkdir(outputDir, { recursive: true })
const axeSource = axeScriptPath ? await fs.readFile(axeScriptPath, 'utf-8') : null

const targetsSchema = z.array(
  z.object({ type: z.string(), webSocketDebuggerUrl: z.string().optional() }),
)
const response = await fetch(`${cdpUrl}/json/list`)
if (!response.ok) {
  throw new Error(`Chromium did not list its pages: ${response.status}`)
}
const tabs = targetsSchema.parse(await response.json())
const tab = tabs.find((candidate) => candidate.type === 'page')
if (tab?.webSocketDebuggerUrl === undefined) {
  throw new Error(`No Chromium page target found at ${cdpUrl}`)
}

const socket = new WebSocket(tab.webSocketDebuggerUrl)
/** @type {Map<number, PromiseWithResolvers<unknown>>} */
const pending = new Map()
let commandId = 0

const connection = Promise.withResolvers()
socket.addEventListener('open', connection.resolve, { once: true })
socket.addEventListener('error', connection.reject, { once: true })
await connection.promise

const replySchema = z.object({
  error: z.object({ message: z.string() }).optional(),
  id: z.number().optional(),
  result: z.unknown().optional(),
})

socket.addEventListener('message', (event) => {
  const message = replySchema.parse(JSON.parse(z.string().parse(event.data)))
  // CDP also publishes events without a request ID.
  if (message.id === undefined) {
    return
  }
  const request = pending.get(message.id)
  if (!request) {
    return
  }
  pending.delete(message.id)
  if (message.error) {
    request.reject(new Error(message.error.message))
  } else {
    request.resolve(message.result)
  }
})

/**
 * @param {string} method - CDP command.
 * @param {object} params - Command parameters.
 */
const send = async function send(method, params = {}) {
  commandId += 1
  /** @type {PromiseWithResolvers<unknown>} */
  const request = Promise.withResolvers()
  pending.set(commandId, request)
  socket.send(JSON.stringify({ id: commandId, method, params }))
  return await request.promise
}

const evaluationSchema = z.object({
  exceptionDetails: z
    .object({
      exception: z.object({ description: z.string().optional() }).optional(),
      text: z.string().optional(),
    })
    .optional(),
  result: z.object({ value: z.unknown().optional() }),
})

/**
 * @param {string} expression - JavaScript to run in the page.
 * @param {boolean} awaitPromise - Wait for the expression's promise to settle.
 */
const evaluate = async function evaluate(expression, awaitPromise = false) {
  const result = evaluationSchema.parse(
    await send('Runtime.evaluate', { awaitPromise, expression, returnByValue: true }),
  )
  if (result.exceptionDetails) {
    const description = result.exceptionDetails.exception?.description
    throw new Error(description ?? result.exceptionDetails.text ?? 'Browser evaluation failed')
  }
  return result.result.value
}

/**
 * @param {string} expression - A boolean condition in the page.
 * @param {string} label - Condition to report on timeout.
 * @param {number} remaining - Number of attempts left.
 */
const waitFor = async function waitFor(expression, label, remaining = 60) {
  if (remaining === 0) {
    throw new Error(`Timed out waiting for ${label}`)
  }
  if ((await evaluate(expression)) === true) {
    return
  }
  await delay(200)
  await waitFor(expression, label, remaining - 1)
}

/** @type {string[]} */
const failures = []

/**
 * @param {boolean} condition - Whether the check passed.
 * @param {string} message - Failure to include in the audit report.
 */
const assert = function assert(condition, message) {
  if (!condition) {
    failures.push(message)
  }
}

const focusSchema = z
  .object({ label: z.string(), outlineStyle: z.string(), outlineWidth: z.string() })
  .nullable()

/** @returns {Promise<z.infer<typeof focusSchema>>} Focus styles or null after 40 tabs. */
const findFilterFocus = async function findFilterFocus(remaining = 40) {
  if (remaining === 0) {
    return null
  }
  await send('Input.dispatchKeyEvent', { code: 'Tab', key: 'Tab', type: 'keyDown' })
  await send('Input.dispatchKeyEvent', { code: 'Tab', key: 'Tab', type: 'keyUp' })
  const focus = await evaluate(`(() => {
    const active = document.activeElement
    if (active?.getAttribute('aria-label') !== 'All updates') return null
    const styles = getComputedStyle(active)
    return {
      label: active.getAttribute('aria-label'),
      outlineStyle: styles.outlineStyle,
      outlineWidth: styles.outlineWidth,
    }
  })()`)
  return focusSchema.parse(focus) ?? (await findFilterFocus(remaining - 1))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Network.enable')
await send('Network.setCookie', {
  name: 'cookieConsent',
  url: baseUrl,
  value: JSON.stringify({
    analytics: false,
    marketing: false,
    necessary: true,
    preferences: false,
  }),
})

const initialSchema = z.object({
  articleCount: z.number(),
  filterCount: z.number(),
  firstArticleWidth: z.number().nullable(),
  h1: z.string().nullable(),
  latest: z.boolean(),
  overflow: z.object({ document: z.number(), viewport: z.number() }),
  selectedFilter: z.string().nullable(),
  updateCount: z.string().nullable(),
})
const filteredSchema = z.object({
  articleCount: z.number(),
  categories: z.array(z.string()),
  selected: z.string().nullish(),
})

/** @param {{height: number, name: string, width: number}} viewport - Browser dimensions to audit. */
const auditViewport = async function auditViewport(viewport) {
  await send('Emulation.setDeviceMetricsOverride', {
    deviceScaleFactor: 1,
    height: viewport.height,
    mobile: false,
    screenHeight: viewport.height,
    screenWidth: viewport.width,
    width: viewport.width,
  })
  await send('Page.navigate', { url: `${baseUrl}/whats-new` })
  await waitFor(
    // The page shows before React takes over, and clicks before that are lost.
    `document.readyState === 'complete' && document.querySelectorAll('main article').length >= 20 &&
      Object.keys(document.querySelector('button[aria-label="All updates"]') ?? {})
        .some((key) => key.startsWith('__reactProps'))`,
    `${viewport.name} changelog`,
  )
  await evaluate(
    `(async () => {
      await document.fonts.ready
      window.scrollTo(0, 0)
      for (const selector of ['#hubspot-conversations-iframe', '[data-testid="cookie-consent"]']) {
        const node = document.querySelector(selector)
        if (node) node.style.setProperty('display', 'none', 'important')
      }
    })()`,
    true,
  )

  const initialState = await evaluate(`(() => {
    const main = document.querySelector('main')
    const allButton = document.querySelector('button[aria-label="All updates"]')
    const articles = [...document.querySelectorAll('main article')]
    const firstArticle = articles[0]
    const firstBounds = firstArticle?.getBoundingClientRect()
    return {
      articleCount: articles.length,
      filterCount: document.querySelectorAll('button[aria-pressed]').length,
      firstArticleWidth: firstBounds ? Math.round(firstBounds.width) : null,
      h1: main?.querySelector('h1')?.textContent.trim() ?? null,
      latest: firstArticle?.textContent.includes('Latest release') ?? false,
      overflow: {
        document: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
      },
      selectedFilter: allButton?.getAttribute('aria-pressed') ?? null,
      updateCount: main?.querySelector('[aria-live="polite"]')?.textContent.trim() ?? null,
    }
  })()`)

  const initial = initialSchema.parse(initialState)
  await evaluate(`document.querySelector('button[aria-label="Chat & commands"]')?.click()`)
  await waitFor(
    `document.querySelector('main [aria-live="polite"]')?.textContent.trim() === '10 updates'`,
    `${viewport.name} filtered updates`,
  )
  const filteredState = await evaluate(`(() => ({
    articleCount: document.querySelectorAll('main article').length,
    selected: document.querySelector('button[aria-label="Chat & commands"]')?.getAttribute('aria-pressed'),
    categories: [...document.querySelectorAll('main article > div:first-child > span:first-child')]
      .map((node) => node.textContent.trim()),
  }))()`)

  const filtered = filteredSchema.parse(filteredState)
  await evaluate(`document.querySelector('button[aria-label="All updates"]')?.click()`)
  await waitFor(
    `document.querySelector('main [aria-live="polite"]')?.textContent.trim() === '${initial.articleCount} updates'`,
    `${viewport.name} restored updates`,
  )

  await evaluate(`document.body.focus()`)
  const keyboardFocus = await findFilterFocus()

  let violations = []
  if (axeSource !== null && axeSource !== '') {
    await evaluate(axeSource)
    const axeResult = await evaluate(
      `axe.run(document.querySelector('main'), {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        },
        resultTypes: ['violations'],
      }).then(({ violations }) => violations.map(({ id, impact, help, nodes }) => ({
        help,
        id,
        impact,
        nodes: nodes.map(({ failureSummary, html, target }) => ({ failureSummary, html, target })),
      })))`,
      true,
    )
    violations = z.array(z.unknown()).parse(axeResult)
  }

  await evaluate(`window.scrollTo(0, 0)`)
  await evaluate(`(() => {
    for (const selector of [
      '#hubspot-conversations-iframe',
      '#hubspot-messages-iframe-container',
      'iframe[src*="hubspot"]',
    ]) {
      for (const node of document.querySelectorAll(selector)) {
        node.style.setProperty('display', 'none', 'important')
      }
    }
  })()`)
  const screenshot = await send('Page.captureScreenshot', {
    captureBeyondViewport: false,
    format: 'png',
    fromSurface: true,
  })
  await fs.writeFile(
    path.join(outputDir, `whats-new-${viewport.name}.png`),
    Buffer.from(z.object({ data: z.string() }).parse(screenshot).data, 'base64'),
  )

  assert(initial.h1 === "What's new", `${viewport.name}: page heading changed`)
  assert(initial.articleCount > 10, `${viewport.name}: releases are missing`)
  assert(initial.filterCount === 5, `${viewport.name}: expected five release filters`)
  assert(initial.selectedFilter === 'true', `${viewport.name}: all filter not selected`)
  assert(
    initial.updateCount === `${initial.articleCount} updates`,
    `${viewport.name}: wrong update count`,
  )
  assert(initial.latest, `${viewport.name}: latest release is not identified`)
  assert(filtered.articleCount === 10, `${viewport.name}: chat filter returned wrong count`)
  assert(filtered.selected === 'true', `${viewport.name}: chat filter not selected`)
  assert(
    filtered.categories.every((category) => ['Chat', 'Commands'].includes(category)),
    `${viewport.name}: chat filter leaked another category`,
  )
  assert(
    initial.overflow.document <= initial.overflow.viewport,
    `${viewport.name}: page overflows horizontally`,
  )
  assert(
    (initial.firstArticleWidth ?? 0) <= (viewport.name === 'mobile' ? 358 : 860),
    `${viewport.name}: release card width is unexpected`,
  )
  assert(
    keyboardFocus?.outlineStyle !== 'none' && keyboardFocus?.outlineWidth !== '0px',
    `${viewport.name}: filter lacks visible keyboard focus`,
  )
  assert(violations.length === 0, `${viewport.name}: axe violations ${JSON.stringify(violations)}`)

  return { filtered, initial, keyboardFocus, viewport: viewport.name, violations }
}

// Both viewports share a single browser tab.
const audits = [
  await auditViewport({ height: 1000, name: 'desktop', width: 1440 }),
  await auditViewport({ height: 844, name: 'mobile', width: 390 }),
]

await fs.writeFile(
  path.join(outputDir, 'whats-new-audit.json'),
  `${JSON.stringify({ audits, failures }, null, 2)}\n`,
)
socket.close()

if (failures.length > 0) {
  throw new Error(`What's New verification failed:\n${failures.join('\n')}`)
}

console.log(`What's New verification passed for ${audits.length} viewports`)
