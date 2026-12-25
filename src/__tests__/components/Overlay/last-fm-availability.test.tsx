import { screen, waitFor } from '@testing-library/react'
import { domAnimation, LazyMotion } from 'framer-motion'
import { afterEach, describe, expect, it, vi } from 'vitest'

const saved = [
  { key: 'lastFmOverlay', value: true },
  { key: 'lastFmUsername', value: 'listener' },
  { key: 'commandLastFm', value: true },
]
const nowPlaying = {
  recenttracks: {
    track: [
      {
        '@attr': { nowplaying: 'true' },
        album: { '#text': 'Sample album' },
        artist: { '#text': 'Sample artist' },
        name: 'Sample song',
      },
    ],
  },
}

// Several modules read the flag while loading, so each case loads them again.
const load = async ({ available }: { available: boolean }) => {
  vi.resetModules()
  vi.stubEnv('NEXT_PUBLIC_LASTFM_API_KEY', 'test-key')
  const { featureFlags } = await import('@/lib/feature-flags')
  featureFlags.enableLastFmOverlay = available
  const { renderDashboard, stubSettingsApi } = await import('../Dashboard/settings-api')
  const { patches } = stubSettingsApi({ settings: saved })
  const settingsFetch = globalThis.fetch
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    requests.push(input)
    return input.startsWith('/lastfm-proxy')
      ? Response.json(nowPlaying)
      : await settingsFetch(input, init)
  })
  return {
    lastFmRequests: () => requests.filter((url) => url.startsWith('/lastfm-proxy')),
    patches,
    renderDashboard,
    requests,
  }
}

const renderStreamOverlay = async ({ available }: { available: boolean }) => {
  const api = await load({ available })
  const { AnimatedLastFm } = await import('@/components/Overlay/lastfm/animated-last-fm')
  const { useSettingValue } = await import('@/lib/hooks/use-setting-enabled')
  const SavedUsername = () => <output>{useSettingValue('lastFmUsername')}</output>
  api.renderDashboard(
    <LazyMotion features={domAnimation}>
      <SavedUsername />
      <AnimatedLastFm block={{ matchId: null, team: null, type: null }} />
    </LazyMotion>,
  )
  // The saved settings have arrived, so an enabled overlay would now be asking for a song.
  await screen.findByText('listener')
  return api
}

const renderSettings = async ({ available }: { available: boolean }) => {
  const api = await load({ available })
  const { default: LastFmOverlay } = await import('@/components/Overlay/last-fm-overlay')
  api.renderDashboard(<LastFmOverlay />)
  await screen.findByDisplayValue('listener')
  return api
}

const loadLists = async ({ available }: { available: boolean }) => {
  await load({ available })
  const [{ searchSettings }, { whatsNew, whatsNewSorted }, { plans }] = await Promise.all([
    import('@/components/Dashboard/search-settings'),
    import('@/lib/whats-new'),
    import('@/components/Plan/plans'),
  ])
  return {
    features: plans.flatMap(({ features }) => features),
    found: searchSettings('spotify', false, false).ordered.map(({ key }) => key),
    releases: whatsNewSorted.map(({ id }) => id),
    stored: whatsNew.map(({ id }) => id),
  }
}

describe('Last.fm overlay availability', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('makes no Last.fm request and shows no card on stream while hidden', async () => {
    const { lastFmRequests } = await renderStreamOverlay({ available: false })
    expect(lastFmRequests()).toStrictEqual([])
    expect(document.querySelector('#main-screen-lastfm')).toBeNull()
  })

  it('polls and shows the song on stream once available', async () => {
    const { lastFmRequests } = await renderStreamOverlay({ available: true })
    await expect(screen.findByText('Sample song')).resolves.toBeInTheDocument()
    expect(lastFmRequests()).toHaveLength(1)
  })

  it('hides the overlay switch but keeps what !song needs, without saving anything', async () => {
    const { patches } = await renderSettings({ available: false })
    expect(screen.queryByText('Show currently playing song')).toBeNull()
    expect(screen.queryByText('Track Title')).toBeNull()
    expect(screen.getByLabelText('Last.fm Username')).toHaveValue('listener')
    expect(screen.getByText('Enable !song command')).toBeInTheDocument()
    expect(patches).toStrictEqual([])
  })

  it('brings back the switch with the saved choice once available', async () => {
    const { patches } = await renderSettings({ available: true })
    expect(screen.getByText('Show currently playing song')).toBeInTheDocument()
    // The sample card only renders while the saved overlay setting is on.
    await waitFor(() => {
      expect(screen.getByText('Track Title')).toBeInTheDocument()
    })
    expect(patches).toStrictEqual([])
  })

  it('leaves the overlay out of search and feature lists while hidden', async () => {
    const { features, found, releases, stored } = await loadLists({ available: false })
    expect(found).not.toContain('lastFmOverlay')
    expect(found).toStrictEqual(expect.arrayContaining(['lastFmUsername', 'commandLastFm']))
    expect(releases).not.toContain('lastfm-fix')
    expect(releases).toHaveLength(stored.length - 1)
    expect(features).toContain('Spotify / YouTube integration (!song command)')
  })

  it('lists the overlay again once available', async () => {
    const { features, found, releases, stored } = await loadLists({ available: true })
    expect(found).toContain('lastFmOverlay')
    expect(releases).toContain('lastfm-fix')
    expect(releases).toHaveLength(stored.length)
    expect(features).toContain('Spotify / YouTube integration (overlay and !song command)')
  })
})
