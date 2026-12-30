import fs from 'node:fs/promises'
import path from 'node:path'

import { connectPage } from './chromium-page.mjs'
import { checkNavigation, checkPricing } from './homepage-checks.mjs'

const {
  FRONTEND_BASE_URL: baseUrl,
  FRONTEND_CDP_URL: cdpUrl,
  FRONTEND_OUTPUT_DIR: outputDir,
  FRONTEND_AXE_SCRIPT: axeScript,
} = process.env
const axe = axeScript ? await fs.readFile(axeScript, 'utf8') : null
const { evaluate, send, socket, waitFor } = await connectPage(cdpUrl)
const results = []
const toggle = 'header button[aria-label="Toggle site navigation"]'
const billing = '#pricing fieldset:has(input[value="annual"])'
const pricing = 'header a[href="/#pricing"]'

async function click(selector) {
  const point = await evaluate(`(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find(item => item.getClientRects().length)
    if (!element) return null
    const { left, top, width, height } = element.getBoundingClientRect()
    const x = left + width / 2
    const y = top + height / 2
    return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null
  })()`)
  if (!point) throw new Error(`Missing or obstructed control: ${selector}`)
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { ...point, button: 'left', clickCount: 1, type })
  }
}

// Framer Motion starts after React commits. Wait for the first paint before
// collecting CSS transitions and finite Web Animations for screenshots and axe.
async function settle(scope) {
  await evaluate(
    `(async () => {
    const root = document.querySelector(${JSON.stringify(scope)})
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const animations = root.getAnimations({ subtree: true })
      .filter(animation => Number.isFinite(animation.effect.getComputedTiming().endTime))
    await Promise.allSettled(animations.map(animation => animation.finished))
    return true
  })()`,
    true,
  )
}

async function capture(name, scope) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  await fs.writeFile(path.join(outputDir, name + '.png'), Buffer.from(data, 'base64'))
  if (!axe) return []
  return evaluate(
    `axe.run(document.querySelector(${JSON.stringify(scope)}), {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    resultTypes: ['violations'],
  }).then(({ violations }) => violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })))`,
    true,
  )
}

async function audit(result, mobile) {
  const { width, height, failures } = result
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
  // Start from a fresh document so neither the fragment nor the billing choice carries over.
  await send('Page.navigate', { url: 'about:blank' })
  await waitFor("location.href === 'about:blank'", 'blank page')
  await send('Page.navigate', { url: baseUrl })
  await waitFor(
    "document.readyState === 'complete' && !!document.querySelector('#pricing-title')",
    'homepage',
  )
  await evaluate('document.fonts.ready.then(() => true)', true)
  // The server's HTML can be clicked before React takes over, and React then drops the choice.
  await waitFor(
    `[${JSON.stringify(toggle)}, ${JSON.stringify(billing + ' input')}].every(selector =>
      Object.keys(document.querySelector(selector) ?? {}).some(key => key.startsWith('__reactProps')))`,
    'React hydration',
  )
  if (axe) await evaluate(axe)
  if (mobile) {
    await click(toggle)
    await waitFor(
      `document.querySelector('${toggle}').getAttribute('aria-expanded') === 'true'`,
      'open menu',
    )
    await waitFor(
      `(() => {
      const id = document.querySelector('${toggle}').getAttribute('aria-controls')
      const panel = document.getElementById(id)
      return panel && getComputedStyle(panel).opacity === '1'
    })()`,
      'visible menu',
    )
    await settle('header')
  }
  result.navigation = await evaluate(`(() => {
    const links = region => [...document.querySelectorAll(region + ' nav a')]
      .filter(a => a.getClientRects().length).map(a => a.getAttribute('href'))
    return {
      header: links('header'), footer: links('footer'),
      expanded: document.querySelector('${toggle}')?.getAttribute('aria-expanded') === 'true',
      width: innerWidth, documentWidth: document.documentElement.scrollWidth,
    }
  })()`)
  if (result.navigation.width !== width) failures.push('unexpected viewport width')
  failures.push(...checkNavigation(result.navigation, mobile))
  result.headerViolations = await capture('navigation-' + width, 'header nav')
  if (result.headerViolations.length) failures.push('header accessibility violations')

  await click(pricing)
  await waitFor(
    `location.hash === '#pricing' && document.querySelector('#pricing-title').getBoundingClientRect().top < innerHeight`,
    'pricing jump',
  )
  if (mobile) {
    await waitFor(
      `document.querySelector('${toggle}').getAttribute('aria-expanded') === 'false'
      && !document.querySelector('header a[href="/dashboard"]')`,
      'mobile menu dismissal',
    )
  }
  await click('#pricing label:has(input[value="monthly"])')
  for (const type of ['keyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', {
      key: 'ArrowRight',
      code: 'ArrowRight',
      windowsVirtualKeyCode: 39,
      type,
    })
  }
  await waitFor(
    `document.querySelector('${billing} input:checked')?.value === 'annual'`,
    'keyboard selection of annual billing',
  )
  await settle('#pricing')
  result.pricing = await evaluate(`(() => {
    const title = document.querySelector('#pricing-title').getBoundingClientRect()
    const labels = [...document.querySelectorAll('${billing} input[type="radio"]')].map(input => {
      const { left, right } = input.closest('label').getBoundingClientRect()
      return { period: input.value, left, right }
    })
    return {
      width: innerWidth, documentWidth: document.documentElement.scrollWidth, labels,
      hash: location.hash, titleVisible: title.top >= 0 && title.bottom <= innerHeight,
      menuClosed: document.querySelector('${toggle}')?.getAttribute('aria-expanded') === 'false',
      selected: document.querySelector('${billing} input:checked')?.value,
      annualPrice: [...document.querySelectorAll('#pricing section:has(input[value="annual"]:checked) span')]
        .some(element => element.textContent.trim() === '/ year'
          && element.previousElementSibling?.textContent.trim() === '$57'
          && element.checkVisibility({ opacityProperty: true, visibilityProperty: true })),
    }
  })()`)
  failures.push(...checkPricing(result.pricing))
  result.billingViolations = await capture('pricing-' + width, billing)
  if (result.billingViolations.length) failures.push('billing accessibility violations')
}

try {
  await send('Page.enable')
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
  for (const [width, height, mobile] of [
    [1440, 1000, false],
    [390, 844, true],
    [320, 844, true],
  ]) {
    const result = { width, height, failures: [] }
    results.push(result)
    try {
      await audit(result, mobile)
    } catch (error) {
      result.failures.push(error.message)
    }
    if (result.failures.length) {
      console.error(width, result.failures)
      process.exitCode = 1
    }
  }
} finally {
  socket.close()
  await fs.writeFile(
    path.join(outputDir, 'homepage-audit.json'),
    JSON.stringify({ axe: Boolean(axe), results }, null, 2) + '\n',
  )
}
