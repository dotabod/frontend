import type { GetServerSideProps, GetServerSidePropsContext } from 'next'
import type { Session } from 'next-auth'
import { getServerSession } from 'next-auth/next'

import { authOptions } from '@/lib/auth'
import { accountStatus } from '@/lib/server/account-status'

interface DashboardAccessOptions {
  requireAdmin?: boolean
}

// Page props reject undefined, which the session endpoint's JSON drops (a role is optional).
const serializableSession = (session: Session) => ({
  ...session,
  user: Object.fromEntries(Object.entries(session.user).filter(([, value]) => value !== undefined)),
})

export const requireDashboardAccess =
  (options: DashboardAccessOptions = {}): GetServerSideProps =>
  async (context: GetServerSidePropsContext) => {
    const session = await getServerSession(context.req, context.res, authOptions)

    if (!session) {
      return {
        redirect: {
          destination: '/login',
          permanent: false,
        },
      }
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
        return {
          redirect: {
            destination: '/api/auth/signout?callbackUrl=%2Flogin',
            permanent: false,
          },
        }
      }

      if (status === 'banned') {
        return {
          redirect: {
            destination: '/error?error=ACCOUNT_BANNED',
            permanent: false,
          },
        }
      }
    }

    if (session.user?.role === 'chatter') {
      return {
        redirect: {
          destination: '/verify?error=chatter',
          permanent: false,
        },
      }
    }

    if (options.requireAdmin === true && session.user?.role?.includes('admin') !== true) {
      return {
        redirect: {
          destination: '/404',
          permanent: false,
        },
      }
    }

    // The browser receives this, so it has to be next-auth's own session. The one from
    // lib/api/get-server-session holds a managed channel's decrypted ID.
    return { props: { session: serializableSession(session) } }
  }
