import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'

import { whatsNewDestination } from '@/app/(site)/(default)/whats-new/whats-new-destination'

import { sessionCookies } from './api/session-fixture'

const load = async (cookies: Record<string, string>) => {
  const request = new NextRequest('https://dotabod.com/whats-new')
  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value)
  }
  return await whatsNewDestination(request)
}

describe('public release notes', () => {
  it('serves the public page to guests', async () => {
    await expect(load({})).resolves.toBeNull()
  })

  it('redirects members to the dashboard before rendering the public page', async () => {
    await expect(load(await sessionCookies('member'))).resolves.toBe('/dashboard/whats-new')
  })
})
