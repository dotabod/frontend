import type { Metadata } from 'next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { generateMetadata as giftMetadata } from '@/app/(site)/(streamer)/[username]/gift/page'
import { generateMetadata as matchesMetadata } from '@/app/(site)/(streamer)/[username]/matches/page'
import { generateMetadata as profileMetadata } from '@/app/(site)/(streamer)/[username]/page'
import { generateMetadata as heroMetadata } from '@/app/(site)/(streamer)/[username]/set/[hero-id]/page'
import { generateMetadata as setMetadata } from '@/app/(site)/(streamer)/[username]/set/page'
import blogPostSources from '@/generated/blog-posts.json'
import prisma from '@/lib/db'

const AVATAR = 'https://static-cdn.jtvnw.net/jtv_user_pictures/avatar-300x300.png'
const DEFAULT_IMAGE = 'https://dotabod.com/images/welcome.png'

const username = 'streamer'
const params = Promise.resolve({ 'hero-id': '2', username })
const searchParams = Promise.resolve({})

const routes: [string, () => Promise<Metadata>][] = [
  ['/[username]', async () => await profileMetadata({ params })],
  ['/[username]/gift', async () => await giftMetadata({ params, searchParams })],
  ['/[username]/matches', async () => await matchesMetadata({ params, searchParams })],
  ['/[username]/set', async () => await setMetadata({ params })],
  ['/[username]/set/[hero-id]', async () => await heroMetadata({ params })],
]

const spyOnReads = (image: string | null) => {
  const user = vi.mocked(vi.spyOn(prisma.user, 'findFirst'), { partial: true })
  // A variable rather than a literal, so the joined relations are allowed beside the user columns.
  const record = {
    Account: null,
    cosmeticLoadouts: [
      { heroId: 2, heroName: 'Axe', items: [], updatedAt: new Date('2026-01-01T00:00:00Z') },
    ],
    createdAt: new Date('2025-01-01T00:00:00Z'),
    displayName: 'Streamer',
    id: 'user-id',
    image,
    name: username,
    settings: [],
  }
  user.mockResolvedValue(record)
  vi.spyOn(prisma.matches, 'findFirst').mockResolvedValue(null)
  vi.spyOn(prisma.matches, 'findMany').mockResolvedValue([])
  vi.mocked(vi.spyOn(prisma.matches, 'groupBy'), { partial: true }).mockResolvedValue([])
  vi.spyOn(prisma.subscription, 'findMany').mockResolvedValue([])
  return user
}

describe('streamer share images', () => {
  beforeEach(() => {
    vi.stubEnv('IS_IN_MAINTENANCE_MODE', 'false')
    vi.stubEnv('NEXT_PUBLIC_IS_IN_MAINTENANCE_MODE', 'false')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(routes)('%s shares the avatar as a small card', async (_route, metadata) => {
    spyOnReads(AVATAR)

    const { openGraph, twitter } = await metadata()

    expect(openGraph?.images).toStrictEqual([{ alt: 'Streamer’s avatar', url: AVATAR }])
    expect(twitter).toStrictEqual({ card: 'summary' })
  })

  it.each(routes)('%s keeps the default image without an avatar', async (_route, metadata) => {
    spyOnReads(null)

    const { openGraph, twitter } = await metadata()

    expect(openGraph?.images).toStrictEqual([DEFAULT_IMAGE])
    expect(twitter).toStrictEqual({ card: 'summary_large_image' })
  })

  it.each(routes)('%s gives nothing for a missing profile', async (_route, metadata) => {
    spyOnReads(AVATAR).mockResolvedValue(null)

    await expect(metadata()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})

const postMetadata = async (slug: string) => {
  // Imported late, so that the added post is there when the sources are read.
  const { generateMetadata } = await import('@/app/(site)/(default)/blog/[slug]/page')
  return await generateMetadata({ params: Promise.resolve({ slug }) })
}

describe('blog post share images', () => {
  blogPostSources.push({
    slug: 'post-with-image',
    source: '---\ntitle: With an image\ndate: 2026-01-01\nimage: /images/post.png\n---\nBody\n',
  })

  it('shares the image named in the frontmatter', async () => {
    const { openGraph, twitter } = await postMetadata('post-with-image')

    expect(openGraph?.images).toStrictEqual([{ alt: 'With an image', url: '/images/post.png' }])
    expect(twitter).toStrictEqual({ card: 'summary_large_image' })
  })

  it('keeps the default image for a post without one', async () => {
    const { openGraph } = await postMetadata('introducing-dotabod')

    expect(openGraph?.images).toStrictEqual([DEFAULT_IMAGE])
  })
})
