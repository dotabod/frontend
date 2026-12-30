import { afterEach, describe, expect, it, vi } from 'vitest'

import * as route from '@/app/api/featured-users/route'
import prisma from '@/lib/db'

describe('featured streamers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns an empty list when there are no live streamers', async () => {
    vi.spyOn(prisma.user, 'findMany').mockResolvedValue([])
    const res = await route.GET()
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({ topLive: [] })
  })

  it('reports a database outage without exposing the database', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue()
    vi.spyOn(prisma.user, 'findMany').mockRejectedValue(
      new Error("Can't reach database server at private-host"),
    )
    const res = await route.GET()
    expect(res.status).toBe(503)
    await expect(res.text()).resolves.toBe('')
    expect(warn).toHaveBeenCalledWith(
      'Featured streamers unavailable because the database connection failed',
    )
  })

  it('preserves an unexpected query failure as a server error', async () => {
    vi.spyOn(prisma.user, 'findMany').mockRejectedValue(new Error('Query failed'))
    const res = await route.GET()
    expect(res.status).toBe(500)
  })

  it('accepts only GET, so Next answers 405 for the rest', () => {
    expect(Object.keys(route)).toStrictEqual(['GET'])
  })
})
