import type { Setting } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'

import { POST } from '@/app/api/diagnostics/overlay-page/route'
import prisma from '@/lib/db'

import { apiRequest } from './api-fixtures'

const report = async (userId: string) =>
  await POST(apiRequest('/api/diagnostics/overlay-page', { body: { userId }, method: 'POST' }))

describe('overlay page diagnostic beacon', () => {
  const settings: {
    upsert: (args: Prisma.SettingUpsertArgs) => Promise<Partial<Setting>>
  } = prisma.setting
  const upsert = vi.spyOn(settings, 'upsert')

  it('records that the requested overlay page executed', async () => {
    upsert.mockResolvedValue({})
    const response = await report('00000000-0000-4000-8000-000000000000')

    expect(response.status).toBe(204)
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
    const response = await report('bad')
    expect(response.status).toBe(422)
    expect(upsert).not.toHaveBeenCalled()
  })

  it('returns not found when the overlay user no longer exists', async () => {
    upsert.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', {
        clientVersion: 'test',
        code: 'P2003',
      }),
    )
    const response = await report('00000000-0000-4000-8000-000000000000')

    expect(response.status).toBe(404)
  })

  it('rethrows unrelated database failures', async () => {
    const outage = new Prisma.PrismaClientUnknownRequestError('Database unavailable', {
      clientVersion: 'test',
    })
    upsert.mockRejectedValue(outage)
    await expect(report('00000000-0000-4000-8000-000000000000')).rejects.toBe(outage)
  })
})
