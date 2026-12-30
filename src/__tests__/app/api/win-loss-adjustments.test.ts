import type { Prisma, WinLossAdjustment } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const { POST } = await import('@/app/api/win-loss-adjustments/route')
const USER_ID = 'user-1'
const postRequest = async (body: Pick<WinLossAdjustment, 'delta' | 'lobbyType' | 'won'>) =>
  await POST(apiRequest('/api/win-loss-adjustments', { body, method: 'POST' }))

describe('win-loss adjustments API', () => {
  const adjustments: {
    create: (
      args: Prisma.WinLossAdjustmentCreateArgs,
    ) => Promise<Pick<WinLossAdjustment, 'createdAt'>>
  } = prisma.winLossAdjustment
  const create = vi.spyOn(adjustments, 'create')

  beforeEach(() => {
    getServerSession.mockResolvedValue(apiSession({ id: USER_ID }))
    create.mockResolvedValue({ createdAt: new Date('2026-09-04T12:00:00.000Z') })
  })

  it('stores one authenticated ranked win correction', async () => {
    const response = await postRequest({ delta: 1, lobbyType: 7, won: true })

    expect(response.status).toBe(201)
    expect(create).toHaveBeenCalledWith({
      data: { delta: 1, lobbyType: 7, userId: USER_ID, won: true },
      select: { createdAt: true },
    })
  })

  it('stores a multi-game subtraction as one correction', async () => {
    const response = await postRequest({ delta: -3, lobbyType: 0, won: false })

    expect(response.status).toBe(201)
    expect(create).toHaveBeenCalledWith({
      data: { delta: -3, lobbyType: 0, userId: USER_ID, won: false },
      select: { createdAt: true },
    })
  })

  it('rejects a correction from an unauthenticated request', async () => {
    getServerSession.mockResolvedValue(null)
    const response = await postRequest({ delta: 1, lobbyType: 7, won: true })

    expect(response.status).toBe(403)
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects a zero correction', async () => {
    const response = await postRequest({ delta: 0, lobbyType: 7, won: true })

    expect(response.status).toBe(422)
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects a correction larger than the dashboard limit', async () => {
    const response = await postRequest({ delta: -1001, lobbyType: 7, won: true })

    expect(response.status).toBe(422)
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects an unsupported lobby type', async () => {
    const response = await postRequest({ delta: 1, lobbyType: 3, won: true })

    expect(response.status).toBe(422)
    expect(create).not.toHaveBeenCalled()
  })
})
