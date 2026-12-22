// @vitest-environment node
import { randomUUID } from 'node:crypto'

import { afterAll, describe, expect, test } from 'vitest'

import prisma from '@/lib/db'

import { readOverlaySettings } from '../overlay-settings'

const describePostgres =
  process.env.RUN_OVERLAY_POSTGRES_TESTS === 'true' ? describe : describe.skip

describePostgres('Overlay settings snapshot', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  test('reads linked records and fresh entitlements without returning the OBS password', async () => {
    const id = randomUUID()
    const user = await prisma.user.create({
      data: { id, name: id },
    })
    try {
      await expect(readOverlaySettings(id)).resolves.toMatchObject({
        Account: null,
        SteamAccount: [],
        settings: [],
        subscription: [],
      })
      const { steam32Id } = await prisma.steamAccount.create({
        data: { connectedUserIds: [], mmr: 4200, steam32Id: -42, userId: id },
      })
      await prisma.setting.createMany({
        data: [
          { key: 'obsServerPassword', userId: id, value: 'hidden' },
          { key: 'chatters', userId: id, value: { rank: { enabled: false } } },
        ],
      })
      await prisma.subscription.createMany({
        data: [
          { isGift: true, status: 'ACTIVE', tier: 'PRO', transactionType: 'LIFETIME', userId: id },
          { isGift: true, status: 'ACTIVE', tier: 'PRO', transactionType: 'RECURRING', userId: id },
          { status: 'TRIALING', tier: 'PRO', transactionType: 'RECURRING', userId: id },
        ],
      })
      const row = await readOverlaySettings(id)
      expect(row?.SteamAccount).toStrictEqual([{ leaderboard_rank: null, mmr: 4200, steam32Id }])
      expect(row?.settings).toStrictEqual([
        { key: 'chatters', value: { rank: { enabled: false } } },
      ])
      expect(row?.subscription.map(({ transactionType }) => transactionType)).toStrictEqual([
        'LIFETIME',
        'RECURRING',
      ])
    } finally {
      await prisma.user.delete({ where: { id: user.id } })
    }
    await expect(readOverlaySettings(id)).resolves.toBeUndefined()
  })
})
