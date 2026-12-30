import type { Session } from 'next-auth'
import { cookies, headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'

import { accountStatus } from '@/lib/server/account-status'
import { readSession } from '@/lib/server/read-session'

type DashboardAccess = { redirect: string } | { session: Session }

// The browser receives this session, so it has to be next-auth's own. The one from
// lib/api/get-server-session holds a managed channel's decrypted ID.
export const checkDashboardAccess = async (session: Session | null): Promise<DashboardAccess> => {
  if (!session) {
    return { redirect: '/login' }
  }

  // Ban gate. The jwt() callback already throws ACCOUNT_BANNED at signin,
  // but NextAuth's JWT strategy means a banned user with a live cookie
  // keeps it until the cookie expires. Re-checking on every dashboard
  // navigation closes that window. One DB round-trip per dashboard page
  // load (two while managing a channel, where a ban on either account counts)
  // — acceptable: dashboards are not high-RPS for any single user.
  if (session.user?.id) {
    const status = await accountStatus(session.user)
    if (status === 'sign-in-again') {
      // Not /login, which sends anyone with a live session straight back here.
      return { redirect: '/api/auth/signout?callbackUrl=%2Flogin' }
    }
    if (status === 'banned') {
      return { redirect: '/error?error=ACCOUNT_BANNED' }
    }
  }

  return session.user?.role === 'chatter' ? { redirect: '/verify?error=chatter' } : { session }
}

/** The session behind the page being rendered. The layout and its page share one read. */
export const pageSession = cache(
  async () => await readSession({ cookies: await cookies(), headers: await headers() }),
)
const pageAccess = cache(async () => await checkDashboardAccess(await pageSession()))

/** For the dashboard layout, which must not decide access: it stays mounted between pages. */
export const dashboardSession = async (): Promise<Session | null> => {
  try {
    const access = await pageAccess()
    return 'session' in access ? access.session : null
  } catch {
    // The page awaits the same check and reports the failure.
    return null
  }
}

/** Every dashboard page calls this itself, so each navigation checks access again. */
export const requireDashboardAccess = async ({ requireAdmin = false } = {}): Promise<Session> => {
  const access = await pageAccess()
  if ('redirect' in access) {
    redirect(access.redirect)
  }
  if (requireAdmin && access.session.user?.role?.includes('admin') !== true) {
    notFound()
  }
  return access.session
}
