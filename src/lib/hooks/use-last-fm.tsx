import useSWR from 'swr'
import { z } from 'zod'

import { Settings } from '@/lib/default-settings'
import { isFeatureEnabled } from '@/lib/feature-flags'
import { useSettingEnabled, useSettingValue } from '@/lib/hooks/use-setting-enabled'

const LASTFM_API_KEY = process.env.NEXT_PUBLIC_LASTFM_API_KEY
const LASTFM_PLACEHOLDER_HASH = '2a96cbd8b46e442fc41c2b86b821562f'

const lastFmText = z.object({ '#text': z.string() })
const lastFmResponse = z.object({
  error: z.number().optional(),
  recenttracks: z
    .object({
      track: z.array(
        z.object({
          '@attr': z.object({ nowplaying: z.string().optional() }).optional(),
          album: lastFmText,
          artist: lastFmText,
          image: z.array(lastFmText.extend({ size: z.string() })).optional(),
          name: z.string(),
          url: z.string().optional(),
        }),
      ),
    })
    .optional(),
})

// Last.fm sends HTML-encoded track and artist names. JSX renders them as text.
const decodeHtmlEntities = (s: string): string =>
  s
    .replaceAll(/&#(?<decimal>\d+);/gu, (_, code: string) => String.fromCodePoint(Number(code)))
    .replaceAll(/&#x(?<hex>[0-9a-fA-F]+);/gu, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

export const parseLastFmResponse = function parseLastFmResponse(
  data: z.infer<typeof lastFmResponse>,
) {
  const recentTrack = data.recenttracks?.track[0]
  if (Boolean(data.error) || recentTrack?.['@attr']?.nowplaying !== 'true') {
    return null
  }
  const url =
    recentTrack.image?.find((image) => image.size === 'medium')?.['#text'] ??
    recentTrack.image?.[0]?.['#text'] ??
    null
  const albumArt = url?.includes(LASTFM_PLACEHOLDER_HASH) === true ? null : url

  return {
    album: decodeHtmlEntities(recentTrack.album['#text']),
    albumArt,
    artist: decodeHtmlEntities(recentTrack.artist['#text']),
    title: decodeHtmlEntities(recentTrack.name),
    url: recentTrack.url,
  }
}

const fetchNowPlaying = async (url: string) => {
  try {
    const response = await fetch(url)
    if (!response.ok) {
      return null
    }
    const data = lastFmResponse.safeParse(await response.json())
    return data.success ? parseLastFmResponse(data.data) : null
  } catch {
    // A missing track clears stale artwork and SWR polls again on schedule.
    return null
  }
}

export const useLastFm = () => {
  const settingEnabled = useSettingEnabled(Settings.lastFmOverlay)
  const enabled = isFeatureEnabled('enableLastFmOverlay') && settingEnabled
  const username = useSettingValue(Settings.lastFmUsername)
  const refreshRate = useSettingValue(Settings.lastFmRefreshRate)
  const url =
    enabled && username.length > 0 && Boolean(LASTFM_API_KEY)
      ? `/lastfm-proxy/2.0/?method=user.getrecenttracks&user=${encodeURIComponent(username)}&api_key=${LASTFM_API_KEY}&format=json&limit=1`
      : null

  // SWR coalesces identical tracks, pauses polling while hidden, and ignores
  // late responses after a username change. The card only reads the track.
  const { data } = useSWR(url, fetchNowPlaying, {
    refreshInterval: url === null ? 0 : Math.max(30, refreshRate) * 1000,
    shouldRetryOnError: false,
  })
  return { track: data ?? null }
}
