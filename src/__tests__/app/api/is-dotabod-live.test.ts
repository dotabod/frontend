import type { User } from '@prisma/client'
import { getCurrentScope } from '@sentry/nextjs'
import { describe, expect, it, vi } from 'vitest'

import * as route from '@/app/api/is-dotabod-live/route'
import prisma from '@/lib/db'

describe('is-dotabod-live API', () => {
  const users: { findFirst: () => Promise<Pick<User, 'stream_online'> | null> } = prisma.user
  const findFirst = vi.spyOn(users, 'findFirst')

  it('accepts only GET, so Next answers 405 for the rest', () => {
    expect(Object.keys(route)).toStrictEqual(['GET'])
  })

  it.each([
    [{ stream_online: true }, true],
    [{ stream_online: false }, false],
    [null, false],
  ] as const)('returns the live status for %o', async (row, live) => {
    findFirst.mockResolvedValue(row)
    const res = await route.GET()

    expect(findFirst).toHaveBeenCalledWith({
      select: { stream_online: true },
      where: { name: 'dotabod' },
    })
    await expect(res.json()).resolves.toBe(live)
  })

  it('handles database errors correctly', async () => {
    const captureException = vi
      .spyOn(getCurrentScope(), 'captureException')
      .mockReturnValue('live-error')
    const error = new Error('Database error')
    findFirst.mockRejectedValueOnce(error)
    const res = await route.GET()
    expect(findFirst).toHaveBeenCalledOnce()
    expect(captureException).toHaveBeenCalledOnce()
    expect(captureException.mock.calls[0][0]).toBe(error)
    expect(res.status).toBe(500)
  })
})
