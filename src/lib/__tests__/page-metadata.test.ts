import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

import { avatarShare, IMAGE_HOSTS, pageMetadata } from '@/lib/page-metadata'

const page = { description: 'Description', title: 'Title' }
const avatar = 'https://static-cdn.jtvnw.net/jtv_user_pictures/avatar-300x300.png'

describe(pageMetadata, () => {
  it('shares the default image as a large card', () => {
    const metadata = pageMetadata(page)

    expect(metadata.openGraph?.images).toStrictEqual(['https://dotabod.com/images/welcome.png'])
    expect(metadata.twitter).toStrictEqual({ card: 'summary_large_image' })
  })

  it('shares a given image, keeping the large card unless told otherwise', () => {
    const image = { alt: 'A post', height: 630, url: '/images/post.png', width: 1200 }

    const metadata = pageMetadata({ ...page, image })

    expect(metadata.openGraph?.images).toStrictEqual([image])
    expect(metadata.twitter).toStrictEqual({ card: 'summary_large_image' })
  })
})

describe(avatarShare, () => {
  it('shares an avatar as a small card with alt text and no guessed size', () => {
    expect(avatarShare(avatar, 'Streamer')).toStrictEqual({
      image: { alt: 'Streamer’s avatar', url: avatar },
      twitterCard: 'summary',
    })
  })

  it.each([
    null,
    undefined,
    '',
    'not a url',
    '/images/hero/default.png',
    '//static-cdn.jtvnw.net/avatar.png',
    avatar.replace('https:', 'http:'),
    'data:image/png;base64,AAAA',
    'https://example.com/avatar.png',
    'https://static-cdn.jtvnw.net.example.com/avatar.png',
    'https://static-cdn.jtvnw.net@example.com/avatar.png',
  ])('keeps the default image for %s', (url) => {
    expect(avatarShare(url, 'Streamer')).toStrictEqual({})
  })

  it('allows the same hosts as next/image', async () => {
    // Read as text: importing the config would bring it into the typecheck.
    const config = await readFile('next.config.mjs', 'utf-8')
    const hosts = [...config.matchAll(/hostname: '(?<host>[^']+)'/gu)].map(
      (match) => match.groups?.host,
    )

    expect(hosts).toStrictEqual(IMAGE_HOSTS)
  })
})
