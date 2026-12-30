import type { Setting } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const { GET } = await import('@/app/api/diagnostics/status/route')

describe('diagnostics status API', () => {
  const settings: { findMany: () => Promise<Pick<Setting, 'key' | 'updatedAt'>[]> } = prisma.setting
  const findMany = vi.spyOn(settings, 'findMany')

  it('rejects unauthenticated requests', async () => {
    getServerSession.mockResolvedValue(null)
    const response = await GET(apiRequest('/api/diagnostics/status'))
    expect(response.status).toBe(403)
    expect(findMany).not.toHaveBeenCalled()
  })

  it('returns only diagnostic timestamps owned by the session user', async () => {
    getServerSession.mockResolvedValue(apiSession({ id: 'owner' }))
    findMany.mockResolvedValue([
      { key: 'gsi_last_seen_at', updatedAt: new Date('2026-09-04T12:00:00Z') },
    ])
    const response = await GET(apiRequest('/api/diagnostics/status'))

    expect(findMany.mock.calls[0]).toMatchObject([{ where: { userId: 'owner' } }])
    await expect(response.json()).resolves.toStrictEqual({
      gsiLastSeenAt: '2026-09-04T12:00:00.000Z',
      overlayPageLastSeenAt: null,
      overlaySocketLastSeenAt: null,
    })
  })
})
