import type { User } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import handler from '@/pages/api/is-dotabod-live'

import { createApiMocks } from './api-fixtures'

describe('is-dotabod-live API', () => {
  const users: { findFirst: () => Promise<Pick<User, 'stream_online'> | null> } = prisma.user
  const findFirst = vi.spyOn(users, 'findFirst')

  it('rejects non-GET methods before reading the database', async () => {
    const { req, res } = createApiMocks({ method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(405)
    expect(res._isEndCalled()).toBeTruthy()
    expect(findFirst).not.toHaveBeenCalled()
  })

  it.each([
    [{ stream_online: true }, true],
    [{ stream_online: false }, false],
    [null, false],
  ] as const)('returns the live status for %o', async (row, live) => {
    findFirst.mockResolvedValue(row)
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)

    expect(findFirst).toHaveBeenCalledWith({
      select: { stream_online: true },
      where: { name: 'dotabod' },
    })
    expect(res._getJSONData()).toBe(live)
  })

  it('handles database errors correctly', async () => {
    const captureException = vi
      .spyOn(getCurrentScope(), 'captureException')
      .mockReturnValue('live-error')
    const { req, res } = createApiMocks({ method: 'GET' })
    const error = new Error('Database error')
    findFirst.mockRejectedValueOnce(error)
    await handler(req, res)
    expect(findFirst).toHaveBeenCalledOnce()
    expect(captureException).toHaveBeenCalledOnce()
    expect(captureException.mock.calls[0][0]).toBe(error)
    expect(res.statusCode).toBe(500)
  })
})
