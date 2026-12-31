import { createContext, runInContext } from 'node:vm'

import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { oldBrowserSupport } from '../old-browser-support'

/* oxlint-disable sonarjs/code-eval -- Runs the inline script the pages send, on fixed code only. */

// A separate context, so removing built-ins can't affect other tests.
const inOldBrowser = async (code: string) => {
  const context = createContext({ URL })
  runInContext('delete Array.prototype.toSorted; delete Promise.withResolvers', context)
  runInContext(oldBrowserSupport, context)
  return z.string().parse(await runInContext(code, context))
}

describe('support for the browser inside OBS 28 to 30', () => {
  it('sorts a copy and leaves the original alone', async () => {
    await expect(
      inOldBrowser(`const a = [3, 1, 2]; JSON.stringify([a.toSorted((x, y) => x - y), a])`),
    ).resolves.toBe('[[1,2,3],[3,1,2]]')
  })

  it('does not add enumerable keys to arrays', async () => {
    await expect(
      inOldBrowser(`const keys = []; for (const key in ['a']) keys.push(key); keys.join()`),
    ).resolves.toBe('0')
  })

  it('settles a promise from outside', async () => {
    await expect(
      inOldBrowser(`const late = Promise.withResolvers(); late.resolve('done'); late.promise`),
    ).resolves.toBe('done')
  })

  it('keeps what the browser already has', () => {
    const context = createContext({ URL })
    runInContext(`Array.prototype.toSorted = () => 'native'`, context)
    runInContext(oldBrowserSupport, context)
    expect(runInContext(`[].toSorted()`, context)).toBe('native')
  })
})
