import 'next-auth/jwt'
import type { User } from 'next-auth'

import type { TwitchRole } from '@/types/twitch'

interface SessionClaims {
  isImpersonating: boolean
  image: string
  twitchId: string
  locale: string
  scope: string
  role?: TwitchRole
}

declare module 'next-auth/jwt' {
  interface JWT extends SessionClaims {
    id: string
    // Who is managing the channel in `id`. Never add this to the session.
    managerId?: string
    name: string
  }
}

declare module 'next-auth' {
  interface User {
    managerId?: string
  }

  interface Session {
    user: User & SessionClaims & { name: string }
  }
}
