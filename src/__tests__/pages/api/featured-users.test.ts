import type { NextApiRequest, NextApiResponse } from 'next'
import { createMocks } from 'node-mocks-http'
import { afterEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import handler from '@/pages/api/featured-users'

describe('featured streamers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns an empty list when there are no live streamers', async () => {
    vi.spyOn(prisma.user, 'findMany').mockResolvedValue([])
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'GET' })
    await expect(handler(req, res)).resolves.toBeUndefined()
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({ topLive: [] })
  })

  it('reports a database outage without exposing the database or returning the response', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue()
    vi.spyOn(prisma.user, 'findMany').mockRejectedValue(
      new Error("Can't reach database server at private-host"),
    )
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'GET' })
    await expect(handler(req, res)).resolves.toBeUndefined()
    expect(res.statusCode).toBe(503)
    expect(res._isEndCalled()).toBeTruthy()
    expect(res._getData()).toBe('')
    expect(warn).toHaveBeenCalledWith(
      'Featured streamers unavailable because the database connection failed',
    )
  })

  it('preserves an unexpected query failure as a server error', async () => {
    vi.spyOn(prisma.user, 'findMany').mockRejectedValue(new Error('Query failed'))
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'GET' })
    await expect(handler(req, res)).resolves.toBeUndefined()
    expect(res.statusCode).toBe(500)
    expect(res._isEndCalled()).toBeTruthy()
  })

  it('ends a rejected method without returning a response or contacting the database', async () => {
    const find = vi.spyOn(prisma.user, 'findMany').mockResolvedValue([])
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: 'POST' })
    await expect(handler(req, res)).resolves.toBeUndefined()
    expect(res.statusCode).toBe(405)
    expect(res._isEndCalled()).toBeTruthy()
    expect(find).not.toHaveBeenCalled()
  })
})
