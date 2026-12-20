import { render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TextWithEmotes } from '../text-with-emotes'

describe(TextWithEmotes, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shares provider requests between poll options and still displays 7TV when BTTV is absent', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        Response.json({ emote_set: { emotes: [{ id: '123', name: 'Wave' }] } }),
      )
    vi.stubGlobal('fetch', request)

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <TextWithEmotes providerAccountId='456' text='Radiant Wave' />
        <TextWithEmotes providerAccountId='456' text='Dire Wave' />
      </SWRConfig>,
    )

    const images = await screen.findAllByRole('img', { name: 'Wave' })
    expect(images).toHaveLength(2)
    expect(images[0]).toHaveAttribute('src', 'https://cdn.7tv.app/emote/123/2x.webp')
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenCalledWith('https://api.betterttv.net/3/cached/users/twitch/456')
    expect(request).toHaveBeenCalledWith('https://7tv.io/v3/users/twitch/456')
  })

  it('renders plain text without contacting either provider before settings arrive', () => {
    const request = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', request)
    render(<TextWithEmotes text='Radiant' />)
    expect(screen.getByText('Radiant')).toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })
})
