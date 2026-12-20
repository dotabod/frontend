import type { Setting } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const { default: handler } = await import('@/pages/api/diagnostics/status')

describe('diagnostics status API', () => {
  const settings: { findMany: () => Promise<Pick<Setting, 'key' | 'updatedAt'>[]> } = prisma.setting
  const findMany = vi.spyOn(settings, 'findMany')

  it('rejects unauthenticated requests', async () => {
    getServerSession.mockResolvedValue(null)
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)
    expect(res.statusCode).toBe(403)
    expect(findMany).not.toHaveBeenCalled()
  })

  it('returns only diagnostic timestamps owned by the session user', async () => {
    getServerSession.mockResolvedValue(apiSession({ id: 'owner' }))
    findMany.mockResolvedValue([
      { key: 'gsi_last_seen_at', updatedAt: new Date('2026-09-04T12:00:00Z') },
    ])
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)

    expect(findMany.mock.calls[0]).toMatchObject([{ where: { userId: 'owner' } }])
    expect(res._getJSONData()).toStrictEqual({
      gsiLastSeenAt: '2026-09-04T12:00:00.000Z',
      overlayPageLastSeenAt: null,
      overlaySocketLastSeenAt: null,
    })
  })
})
