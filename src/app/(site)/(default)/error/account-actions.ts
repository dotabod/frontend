import type { Session } from 'next-auth'

import { reportError } from '@/lib/report-error'
import { accountStatus } from '@/lib/server/account-status'

// The URL alone proves nothing. The actions appear only for a live session whose own account is
// suspended, and never while managing a channel.
export const errorPageProps = async (
  code: string | string[] | undefined,
  readSession: () => Promise<Session | null>,
): Promise<{ showAccountActions?: boolean }> => {
  if (code !== 'ACCOUNT_BANNED') {
    return {}
  }
  try {
    const session = await readSession()
    if (!session || session.user.id === '' || session.user.isImpersonating) {
      return {}
    }
    return { showAccountActions: (await accountStatus(session.user)) === 'banned' }
  } catch (error) {
    reportError('Could not check the account for the error page', error)
    return {}
  }
}
