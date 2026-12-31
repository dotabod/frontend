import { notFound } from 'next/navigation'
import { cache } from 'react'

import { normalizeProfileLogin } from '@/components/profile-sections'
import prisma from '@/lib/db'

import type { StreamerGiftPageProps } from './gift-page'

export const loadRecipient = cache(
  async (username: string): Promise<Omit<StreamerGiftPageProps, 'canceled'>> => {
    const login = normalizeProfileLogin(username)
    if (login === null) {
      notFound()
    }

    const user = await prisma.user.findFirst({
      select: { displayName: true, image: true, name: true },
      where: { bannedAt: null, name: login },
    })
    if (user === null) {
      notFound()
    }

    return { displayName: user.displayName ?? user.name, image: user.image, username: user.name }
  },
)
