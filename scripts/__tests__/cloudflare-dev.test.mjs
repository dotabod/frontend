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
})
