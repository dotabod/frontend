import type { Setting } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'
import handler from '@/pages/api/diagnostics/overlay-page'

import { createApiMocks } from './api-fixtures'

describe('overlay page diagnostic beacon', () => {
  const settings: {
    upsert: (args: Prisma.SettingUpsertArgs) => Promise<Partial<Setting>>
  } = prisma.setting
  const upsert = vi.spyOn(settings, 'upsert')

  it('records that the requested overlay page executed', async () => {
    upsert.mockResolvedValue({})
    const { req, res } = createApiMocks({
      body: { userId: '00000000-0000-4000-8000-000000000000' },
      method: 'POST',
    })
    await handler(req, res)

    expect(res.statusCode).toBe(204)
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          key_userId: {
            key: 'overlay_page_last_seen_at',
            userId: '00000000-0000-4000-8000-000000000000',
          },
        },
      }),
    )
  })

  it('rejects malformed user IDs without writing', async () => {
    const { req, res } = createApiMocks({ body: { userId: 'bad' }, method: 'POST' })
    await handler(req, res)
    expect(res.statusCode).toBe(422)
    expect(upsert).not.toHaveBeenCalled()
  })

  it('returns not found when the overlay user no longer exists', async () => {
    upsert.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', {
        clientVersion: 'test',
        code: 'P2003',
      }),
    )
    const { req, res } = createApiMocks({
      body: { userId: '00000000-0000-4000-8000-000000000000' },
      method: 'POST',
    })

    await handler(req, res)

    expect(res.statusCode).toBe(404)
  })

  it('rethrows unrelated database failures', async () => {
    const outage = new Prisma.PrismaClientUnknownRequestError('Database unavailable', {
      clientVersion: 'test',
    })
    upsert.mockRejectedValue(outage)
    const { req, res } = createApiMocks({
      body: { userId: '00000000-0000-4000-8000-000000000000' },
      method: 'POST',
    })

    await expect(handler(req, res)).rejects.toBe(outage)
  })
})
