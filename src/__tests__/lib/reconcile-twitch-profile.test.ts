import type { Prisma, User } from '@prisma/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createNodePrismaClient } from '@/lib/db'
import { reconcileTwitchProfile } from '@/lib/reconcile-twitch-profile'

const mockHelix = (data: { id: string; login: string; display_name: string }[]) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ data }))
}

const makePrisma = () => {
  const prisma = createNodePrismaClient()
  const users: { update: (args: Prisma.UserUpdateArgs) => Promise<Partial<User>> } = prisma.user
  const update = vi.spyOn(users, 'update').mockResolvedValue({})
  return { prisma, update }
}

describe(reconcileTwitchProfile, () => {
  beforeEach(() => {
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-client-id')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('updates name and displayName when the login changed (login-only rename)', async () => {
    // Edge case: user changed Twitch login from `techleed → jamesleed` but
    // kept the same display name. The jwt() rename-detection check compares
    // preferred_username (= display name), which is unchanged, so it misses
    // the rename. This reconciler is the safety net.
    mockHelix([{ display_name: 'TECHLEED', id: '32474777', login: 'jamesleed' }])
    const { prisma, update } = makePrisma()

    const result = await reconcileTwitchProfile({
      accessToken: 'tok',
      currentDisplayName: 'TECHLEED',
      currentName: 'techleed',
      prisma,
      userId: 'u-1',
    })

    expect(result).toBe('updated')
    expect(update).toHaveBeenCalledOnce()
    expect(update.mock.calls[0][0].data).toMatchObject({
      displayName: 'TECHLEED',
      name: 'jamesleed',
    })
  })

  it('updates when displayName changed (the typical rename)', async () => {
    mockHelix([{ display_name: 'JAMESLEED', id: '32474777', login: 'jamesleed' }])
    const { prisma, update } = makePrisma()

    await reconcileTwitchProfile({
      accessToken: 'tok',
      currentDisplayName: 'TECHLEED',
      currentName: 'techleed',
      prisma,
      userId: 'u-1',
    })

    expect(update.mock.calls[0][0].data).toMatchObject({
      displayName: 'JAMESLEED',
      name: 'jamesleed',
    })
  })

  it('skips the prisma.update when nothing changed (idempotent)', async () => {
    mockHelix([{ display_name: 'TECHLEED', id: '32474777', login: 'techleed' }])
    const { prisma, update } = makePrisma()

    const result = await reconcileTwitchProfile({
      accessToken: 'tok',
      currentDisplayName: 'TECHLEED',
      currentName: 'techleed',
      prisma,
      userId: 'u-1',
    })

    expect(result).toBe('no-change')
    expect(update).not.toHaveBeenCalled()
  })

  it('backfills a NULL displayName from Helix on next sign-in (legacy row recovery)', async () => {
    // Legacy users created before the TwitchProvider.profile() override may
    // have displayName=NULL. Their next sign-in should populate it.
    mockHelix([{ display_name: 'TECHLEED', id: '32474777', login: 'techleed' }])
    const { prisma, update } = makePrisma()

    const result = await reconcileTwitchProfile({
      accessToken: 'tok',
      currentDisplayName: null,
      currentName: 'techleed',
      prisma,
      userId: 'u-1',
    })

    expect(result).toBe('updated')
    expect(update.mock.calls[0][0].data).toMatchObject({
      displayName: 'TECHLEED',
      name: 'techleed',
    })
  })

  it('returns "helix-unavailable" without throwing when /helix/users fails (network blip)', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNRESET'))
    const { prisma, update } = makePrisma()

    const result = await reconcileTwitchProfile({
      accessToken: 'tok',
      currentDisplayName: 'TECHLEED',
      currentName: 'techleed',
      prisma,
      userId: 'u-1',
    })

    expect(result).toBe('helix-unavailable')
    expect(update).not.toHaveBeenCalled()
  })

  it('returns "helix-unavailable" when /helix/users returns empty data', async () => {
    mockHelix([])
    const { prisma, update } = makePrisma()

    const result = await reconcileTwitchProfile({
      accessToken: 'tok',
      currentDisplayName: 'TECHLEED',
      currentName: 'techleed',
      prisma,
      userId: 'u-1',
    })

    expect(result).toBe('helix-unavailable')
    expect(update).not.toHaveBeenCalled()
  })
})
