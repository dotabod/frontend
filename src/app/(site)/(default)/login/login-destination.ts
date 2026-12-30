import type { Session } from 'next-auth'

/** Where a visitor to /login goes instead, or null to show the page. */
export const loginDestination = (session: Session | null) => (session ? '/dashboard' : null)
