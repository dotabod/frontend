import type { Prisma, User } from '@prisma/client'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { GetServerSidePropsContext } from 'next'
import { encode } from 'next-auth/jwt'
import type { JWT } from 'next-auth/jwt'
import { createMocks } from 'node-mocks-http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  dashboardEnvironment,
  renderDashboard,
} from '@/__tests__/components/Dashboard/render-dashboard'
import { createMockRouter, createMockSession } from '@/__tests__/utils/mock-factories'
import prisma from '@/lib/db'

// The secret that dashboardEnvironment sets.
const secret = 'test-auth'
const banned = { error: 'ACCOUNT_BANNED' }
const users: {
  findUnique: (args: Prisma.UserFindUniqueArgs) => Promise<Pick<User, 'bannedAt'> | null>
} = prisma.user
const findUnique = vi.spyOn(users, 'findUnique')

const pageProps = async (claims: Partial<JWT> | null, query: Record<string, string> = banned) => {
  const { getServerSideProps } = await import('@/pages/error')
  const { req, res } = createMocks<
    GetServerSidePropsContext['req'],
    GetServerSidePropsContext['res']
  >()
  if (claims !== null) {
    const { data } = createMockSession()
    req.cookies['__Secure-next-auth.session-token'] = await encode({
      secret,
      token: { ...data.user, ...claims },
    })
  }
  const result = await getServerSideProps({ query, req, res, resolvedUrl: '/error' })
  return 'props' in result ? await result.props : null
}

const renderPage = async (props: { showAccountActions?: boolean } = {}) => {
  const { default: ErrorPage } = await import('@/pages/error')
  renderDashboard(<ErrorPage {...props} />, {
    router: createMockRouter({ pathname: '/error', query: banned }),
  })
}

describe('sign-in error page', () => {
  beforeEach(() => {
    dashboardEnvironment()
    vi.stubEnv('NEXTAUTH_URL', 'https://example.test')
    findUnique.mockResolvedValue({ bannedAt: new Date() })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers account actions to a suspended account with a session', async () => {
    await expect(pageProps({ id: 'user' })).resolves.toStrictEqual({ showAccountActions: true })
  })

  it('sends only the flag to an account that is not suspended', async () => {
    findUnique.mockResolvedValue({ bannedAt: null })
    await expect(pageProps({ id: 'user' })).resolves.toStrictEqual({ showAccountActions: false })
  })

  it.each([
    { claims: null, visitor: 'a signed-out visitor' },
    { claims: { id: 'channel', isImpersonating: true, managerId: 'user' }, visitor: 'a manager' },
  ])('offers nothing to $visitor', async ({ claims }) => {
    await expect(pageProps(claims)).resolves.toStrictEqual({})
    expect(findUnique).not.toHaveBeenCalled()
  })

  it('offers nothing for another error', async () => {
    await expect(pageProps({ id: 'user' }, { error: 'NOT_APPROVED' })).resolves.toStrictEqual({})
    expect(findUnique).not.toHaveBeenCalled()
  })

  it('still shows the error when the account cannot be checked', async () => {
    vi.spyOn(console, 'error').mockReturnValue()
    findUnique.mockRejectedValue(new Error('database unavailable'))
    await expect(pageProps({ id: 'user' })).resolves.toStrictEqual({})
  })

  it('shows no account actions by default', async () => {
    await renderPage()
    expect(screen.getByText(/has been suspended/u)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('opens billing and exports data without starting a sign-in', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 500 }))
    vi.stubGlobal('fetch', request)
    vi.spyOn(console, 'error').mockReturnValue()
    await renderPage({ showAccountActions: true })

    fireEvent.click(screen.getByRole('button', { name: 'Manage billing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Download my data' }))

    await waitFor(() => {
      expect(request.mock.calls.map(([url, init]) => [url, init?.body])).toStrictEqual([
        ['/api/stripe/portal', undefined],
        ['/api/manage-data', '{"action":"export"}'],
      ])
    })
  })

  it('asks before deleting the account', async () => {
    const request = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', request)
    await renderPage({ showAccountActions: true })

    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))

    await expect(screen.findByText(/can't undo this/u)).resolves.toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })
})
