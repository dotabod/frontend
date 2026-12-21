import type { GetServerSidePropsContext } from 'next'
import { createMocks } from 'node-mocks-http'
import { describe, expect, it } from 'vitest'

import { getServerSideProps } from '@/pages/whats-new'

import { sessionCookies } from './api/session-fixture'

const load = async (cookies: Record<string, string>) => {
  const { req, res } = createMocks<
    GetServerSidePropsContext['req'],
    GetServerSidePropsContext['res']
  >({ cookies })
  return await getServerSideProps({ query: {}, req, res, resolvedUrl: '/whats-new' })
}

describe('public release notes', () => {
  it('serves the public page to guests', async () => {
    await expect(load({})).resolves.toStrictEqual({ props: { session: null } })
  })

  it('redirects members to the dashboard before rendering the public page', async () => {
    await expect(load(await sessionCookies('member'))).resolves.toStrictEqual({
      redirect: { destination: '/dashboard/whats-new', permanent: false },
    })
  })
})
