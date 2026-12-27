// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { unstable_readConfig as readConfig } from 'wrangler'

describe('Cloudflare development Worker', () => {
  it('stays off public URLs after Wrangler applies inherited settings', () => {
    const dev = readConfig({ config: 'wrangler.jsonc', env: 'dev' }, { hideWarnings: true })

    // An unset workers_dev can publish the Worker, so require an explicit false.
    expect(dev).toMatchObject({ name: 'frontend-dev', preview_urls: false, workers_dev: false })
    expect(dev.route).toBeUndefined()
    expect(dev.routes ?? []).toHaveLength(0)
  })

  it.each([undefined, 'dev'])('starts on this machine without extra settings (env %s)', (env) => {
    const { hyperdrive } = readConfig({ config: 'wrangler.jsonc', env }, { hideWarnings: true })

    expect(hyperdrive).toHaveLength(1)
    const database = new URL(hyperdrive[0].localConnectionString)
    // Wrangler exits when the password is missing. A remote host could reach real data.
    expect(database.password).not.toBe('')
    expect(database.hostname).toBe('127.0.0.1')
  })
})
