import { PrismaAdapter } from '@next-auth/prisma-adapter'
import { captureException, captureMessage } from '@sentry/nextjs'
import type { Account, NextAuthOptions } from 'next-auth'
import { decode, encode } from 'next-auth/jwt'
import type { JWT } from 'next-auth/jwt'
import CredentialsProvider from 'next-auth/providers/credentials'
import TwitchProvider from 'next-auth/providers/twitch'
import { z } from 'zod'

import prisma from '@/lib/db'
import { isDatabaseUnavailable } from '@/lib/dropped-connection-retry'
import { getTwitchTokens } from '@/lib/get-twitch-tokens'
import { reconcileTwitchProfile } from '@/lib/reconcile-twitch-profile'
import { releaseRecycledTwitchLogin } from '@/lib/release-recycled-twitch-login'
import { twitchHelixProfile } from '@/lib/twitch-helix-profile'
import { getModeratedChannels } from '@/lib/twitch-moderated-channels'
import { parseTwitchProfile, twitchRole } from '@/types/twitch'
import type { TwitchProfile, TwitchRole, TwitchUser } from '@/types/twitch'

import { chatBotScopes, chatVerifyScopes, defaultScopes } from './auth-scopes'

const cookieHeader = z.union([z.string(), z.array(z.string())])
const extractCookieValue = (header: string | string[] | undefined, name: string) => {
  const cookies = Array.isArray(header) ? header : [header ?? '']
  const prefix = `${name}=`
  for (const cookie of cookies) {
    const match = cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix))
    if (match !== undefined) {
      return match.slice(prefix.length)
    }
  }
  return ''
}

const clientId = process.env.TWITCH_CLIENT_ID
const clientSecret = process.env.TWITCH_CLIENT_SECRET
if (
  clientId === undefined ||
  clientId === '' ||
  clientSecret === undefined ||
  clientSecret === ''
) {
  throw new Error('TWITCH_CLIENT_ID or TWITCH_CLIENT_SECRET is not set')
}
const sessionSecret = process.env.NEXTAUTH_SECRET
if (sessionSecret === undefined || sessionSecret === '') {
  throw new Error('NEXTAUTH_SECRET is not set')
}

const chatterScopes = new Set(chatVerifyScopes.split(' '))
const botScopes = new Set(chatBotScopes.split(' '))

const matchesScopes = (granted: string[], expected: Set<string>) =>
  granted.length === expected.size && granted.every((scope) => expected.has(scope))

const getSignInProvider = async (id: string | undefined) => {
  if (id === undefined || id === '') {
    throw new Error('User ID is required')
  }
  const provider = await prisma.user.findFirst({
    select: {
      Account: {
        select: {
          providerAccountId: true,
          requires_refresh: true,
          scope: true,
        },
      },
      admin: {
        select: {
          role: true,
        },
      },
      bannedAt: true,
      displayName: true,
      locale: true,
    },
    where: {
      id,
    },
  })

  // Hard gate: a banned user cannot acquire a JWT. NextAuth surfaces a
  // thrown error to /error?error=<message>; the error page maps
  // ACCOUNT_BANNED to a "you're banned, contact support" copy.
  if (provider?.bannedAt) {
    throw new Error('ACCOUNT_BANNED')
  }

  const twitchId = Number(provider?.Account?.providerAccountId ?? '0')
  if (!provider || !twitchId) {
    throw new Error('Twitch ID is required')
  }
  return { ...provider, twitchId: String(twitchId) }
}

const hasStreamerAccess = (account: Awaited<ReturnType<typeof getSignInProvider>>['Account']) =>
  account?.requires_refresh === false &&
  (account.scope?.split(' ').length ?? 0) > chatterScopes.size

// Managed sessions use the regular user role.
const sessionRole = <T extends TwitchRole | undefined>(role: T, isImpersonating: boolean) =>
  isImpersonating && role === 'admin' ? 'user' : role

const signInAccess = function signInAccess(
  account: Account | null,
  provider: Awaited<ReturnType<typeof getSignInProvider>>,
) {
  const stored = provider.Account
  const granted = (account?.scope ?? '').split(' ')
  const chatter = matchesScopes(granted, chatterScopes)
  const keepStreamerAccess = chatter && hasStreamerAccess(stored)
  const isImpersonating = account?.provider === 'impersonate'

  let role: TwitchRole = 'user'
  const assignedRole = twitchRole.safeParse(provider.admin?.role).data
  if (assignedRole !== undefined) {
    role = sessionRole(assignedRole, isImpersonating)
  } else if (matchesScopes(granted, botScopes)) {
    role = 'bot'
  } else if (chatter && !keepStreamerAccess) {
    role = 'chatter'
  }

  // Verifying a chatter must never replace a streamer's still-valid token or scopes.
  let scope = account?.scope ?? defaultScopes
  if (role === 'chatter') {
    scope = chatVerifyScopes
  } else if (role === 'bot') {
    scope = chatBotScopes
  } else if (keepStreamerAccess) {
    scope = stored?.scope ?? defaultScopes
  }

  return { isImpersonating, role, scope, shouldRefresh: !keepStreamerAccess && !isImpersonating }
}

const signInProfile = (user: TwitchUser, profile: TwitchProfile | undefined, token: JWT) => ({
  // The adapter can return stale names on repeat sign-in. OIDC has the latest
  // rendered name, while only the Helix login is suitable for chat.
  displayName: profile?.preferred_username ?? user.displayName ?? token.name ?? '',
  email: profile?.email ?? user.email,
  image: profile?.picture ?? user.image,
  name: user.name ?? profile?.preferred_username?.toLowerCase() ?? '',
})

const reconcileOnSignIn = async (user: TwitchUser & { id: string }, accessToken: string) => {
  try {
    await reconcileTwitchProfile({
      accessToken,
      currentDisplayName: user.displayName ?? null,
      currentName: user.name ?? null,
      prisma,
      userId: user.id,
    })
  } catch (error) {
    console.error('Error reconciling twitch profile:', error)
    captureException(error)
  }
}

const readSessionToken = async (
  header: string | string[] | undefined,
  channelToImpersonate: number,
) => {
  const secureCookie =
    process.env.NEXTAUTH_URL?.startsWith('https://') ?? Boolean(process.env.VERCEL)
  const cookieName = secureCookie ? '__Secure-next-auth.session-token' : 'next-auth.session-token'
  try {
    const token = await decode({
      secret: sessionSecret,
      token: extractCookieValue(header, cookieName),
    })
    // Channel switching starts from the user's own session.
    return token?.isImpersonating === true ? null : token
  } catch (error) {
    console.error(error)
    captureException(error, { extra: { channelToImpersonate } })
    return null
  }
}

// The error page tells the manager to sign in with Twitch again, or to try again later.
const twitchCheckError = (signInAgain: boolean) =>
  new Error(signInAgain ? 'TWITCH_SIGN_IN_REQUIRED' : 'MODERATOR_CHECK_FAILED')

// Check to make sure they're still a moderator on twitch
const requireTwitchModerator = async (
  tokens: { accessToken: string; providerAccountId: string; scope: string | null },
  userId: string,
  channelToImpersonate: number,
) => {
  if (tokens.scope?.split(' ').includes('user:read:moderated_channels') !== true) {
    throw twitchCheckError(true)
  }

  const response = await getModeratedChannels(tokens.providerAccountId, tokens.accessToken)
  if ('error' in response) {
    throw twitchCheckError(response.signInAgain)
  }

  if (
    !response.some(
      (channel) => Math.trunc(Number(channel.providerAccountId)) === channelToImpersonate,
    )
  ) {
    captureException(new Error('You are not a moderator for this channel'), {
      extra: { channelToImpersonate, userId },
    })
    throw new Error('MODERATOR_ACCESS_DENIED')
  }
}

// The jwt() ban gate only sees the channel being managed, so check the manager here.
const requireUnbannedManager = async (token: JWT | null) => {
  const managerId = token?.id
  if (managerId === undefined || managerId === '') {
    throw new Error('ACCESS_DENIED')
  }
  const manager = await prisma.user.findUnique({
    select: { bannedAt: true },
    where: { id: managerId },
  })
  if (manager?.bannedAt) {
    throw new Error('ACCOUNT_BANNED')
  }
  return managerId
}

// Closed sets bound the fingerprint cardinality on captured events. The
// `/api/auth/_log` endpoint forwards `code` from `req.body`, so an unbounded
// fingerprint would let any client create unbounded Sentry issues.
const KNOWN_NEXTAUTH_ERROR_CODES = new Set([
  'OAUTH_CALLBACK_ERROR',
  'OAUTH_CALLBACK_HANDLER_ERROR',
  'OAUTH_V1_GET_ACCESS_TOKEN_ERROR',
  'OAUTH_PARSE_PROFILE_ERROR',
  'SIGNIN_OAUTH_ERROR',
  'CALLBACK_OAUTH_ERROR',
  'SIGNIN_EMAIL_ERROR',
  'CALLBACK_EMAIL_ERROR',
  'SIGNIN_CREDENTIALS_ERROR',
  'CALLBACK_CREDENTIALS_JWT_ERROR',
  'SESSION_ERROR',
  'JWT_SESSION_ERROR',
  'SIGNOUT_ERROR',
  'LOGGER_ERROR',
  'EVENTS_ERROR',
  'ADAPTER_ERROR_CREATE_USER',
  'ADAPTER_ERROR_GET_USER_BY_EMAIL',
  'ADAPTER_ERROR_GET_USER_BY_ACCOUNT',
  'ADAPTER_ERROR_UPDATE_USER',
  'ADAPTER_ERROR_LINK_ACCOUNT',
  'ADAPTER_ERROR_CREATE_SESSION',
  'ADAPTER_ERROR_GET_SESSION_AND_USER',
  'ADAPTER_ERROR_UPDATE_SESSION',
  'ADAPTER_ERROR_DELETE_SESSION',
  'ADAPTER_ERROR_USE_VERIFICATION_TOKEN',
])
const KNOWN_NEXTAUTH_WARN_CODES = new Set([
  'JWT_AUTO_GENERATED_SIGNING_KEY',
  'NEXTAUTH_URL',
  'EMAIL_FROM',
  'EXPERIMENTAL_API',
  'DEBUG_ENABLED',
])

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  callbacks: {
    async jwt({ token, account, user, profile }) {
      // Save a db lookup
      if (token.id) {
        return { ...token, role: sessionRole(token.role, token.isImpersonating) }
      }

      if (user === undefined || user === null) {
        if (token.sub === undefined || token.sub === '') {
          throw new Error('User ID is required')
        }
        token.id = token.sub
        return token
      }

      const twitchProfile = parseTwitchProfile(profile)
      const newUser = signInProfile(user, twitchProfile, token)

      const provider = await getSignInProvider(user.id || twitchProfile?.sub)
      const { isImpersonating, role, scope, shouldRefresh } = signInAccess(account, provider)

      // Name change case. This case is further handled in the webhook utils for `twitch-events`
      if (
        !isImpersonating &&
        provider.displayName !== null &&
        provider.displayName !== '' &&
        provider.displayName !== newUser.displayName
      ) {
        await prisma.user.update({
          data: {
            displayName: newUser.displayName,
            updatedAt: new Date(),
          },
          where: {
            id: user.id,
          },
        })
      }

      if (shouldRefresh && account) {
        // Set requires_refresh to false if the user is logging in
        // Because this new token will be the fresh one we needed
        await prisma.account.update({
          data: {
            access_token: account.access_token,
            expires_at: account.expires_at,
            refresh_token: account.refresh_token,
            requires_refresh: false,
            scope: account.scope,
            updatedAt: new Date(),
          },
          where: {
            provider_providerAccountId: {
              provider: account.provider,
              providerAccountId: account.providerAccountId,
            },
          },
        })
      }

      return {
        email: newUser.email,
        id: user.id,
        image: newUser.image ?? '',
        isImpersonating,
        locale: provider.locale,
        ...(isImpersonating && { managerId: user.managerId }),
        name: newUser.displayName || newUser.name,
        role,
        scope,
        twitchId: provider.twitchId,
      }
    },
    async session({ token, session }) {
      if (token !== undefined && token !== null) {
        session.user.id = token.isImpersonating
          ? await encode({
              secret: sessionSecret,
              token: {
                id: token.id,
                image: token.picture ?? token.image ?? '',
                isImpersonating: token.isImpersonating,
                locale: '',
                managerId: token.managerId,
                name: '',
                scope: '',
                twitchId: '',
              },
            })
          : token.id
        session.user.isImpersonating = token.isImpersonating
        session.user.locale = token.locale
        session.user.twitchId = token.twitchId
        session.user.role = token.role
        session.user.name = token.name
        session.user.email = token.isImpersonating ? '' : token.email
        session.user.image = token.picture ?? token.image ?? ''
        session.user.scope = token.scope
      }

      return session
    },
  },
  events: {
    // Reconcile users.name + users.displayName against /helix/users on every
    // sign-in. Covers the edge case the jwt() rename check misses: a user
    // changing their Twitch login WITHOUT changing display name (OIDC's
    // preferred_username = display name, so a login-only rename is invisible
    // to the callback). Fire-and-forget — failures get logged + Sentry'd,
    // but never block sign-in.
    //
    // (The previous events.signIn POST to /resubscribe is gone — the jwt()
    // callback's `accounts.requires_refresh = false` write already triggers
    // the backend twitch-events watcher when the value transitions from
    // true, and the 5-min runSubscriptionHealthCheck reconciles missing
    // subs for the no-transition edge case.)
    signIn({ user, account }) {
      if (
        user.id &&
        account?.provider === 'twitch' &&
        account.access_token !== undefined &&
        account.access_token !== ''
      ) {
        void reconcileOnSignIn(user, account.access_token)
      }
    },
  },
  // Forward NextAuth's internal logger to Sentry so the root cause of an
  // OAuthCallback (token-exchange status, profile-fetch response, state-cookie
  // mismatch, etc.) is captured server-side. Without this, the only signal we
  // get is the bare `?error=OAuthCallback` redirect on the login page. We
  // still mirror to console so Vercel function logs keep their familiar
  // `[next-auth]` markers for grep-based triage.
  logger: {
    debug() {
      // Never log provider debug payloads, which can contain tokens and profile data.
    },
    error(code, metadata) {
      // `code` is typed string by NextAuth, but the `/api/auth/_log` POST path
      // unpacks it from `req.body` so a crafted client can send a non-string.
      if (!z.string().safeParse(code).success) {
        return
      }
      // `CLIENT_*` codes come from the browser via /api/auth/_log when
      // next-auth/react's fetch to /api/auth/session blips (ad-blockers, tab
      // closed mid-request, mobile network). They drown out actionable
      // server-side codes like OAUTH_CALLBACK_ERROR.
      if (code.startsWith('CLIENT_')) {
        return
      }
      const maybeError = metadata instanceof Error ? metadata : metadata?.error
      // NextAuth includes the complete OAuth profile in this error's metadata.
      // Report the failed dependency without logging identity or connection details.
      const profileFailure = code === 'OAUTH_PARSE_PROFILE_ERROR'
      const cause = maybeError instanceof Error ? maybeError : new Error(code)
      const error =
        profileFailure && isDatabaseUnavailable(cause)
          ? new Error(
              'Twitch sign-in reached the profile step but could not connect to the database',
            )
          : cause
      const extra = profileFailure || metadata instanceof Error ? undefined : metadata
      console.error(`[next-auth][error][${code}]`, profileFailure ? error.message : metadata)
      const known = KNOWN_NEXTAUTH_ERROR_CODES.has(code) ? code : 'unknown'
      captureException(error, {
        extra,
        // Explicit fingerprint by code, otherwise the `new Error(code)`
        // fallback path collapses every distinct code into one issue
        // (same stacktrace top-frame) — defeats the whole point.
        fingerprint: ['next-auth-error', known],
        tags: {
          code: known === 'unknown' ? code.slice(0, 60) : code,
          source: 'next-auth',
        },
      })
    },
    warn(code) {
      if (!z.string().safeParse(code).success) {
        return
      }
      console.warn(`[next-auth][warn][${code}]`)
      const known = KNOWN_NEXTAUTH_WARN_CODES.has(code) ? code : 'unknown'
      captureMessage('next-auth warning', {
        fingerprint: ['next-auth-warn', known],
        level: 'warning',
        tags: {
          code: known === 'unknown' ? code.slice(0, 60) : code,
          source: 'next-auth',
        },
      })
    },
  },
  pages: {
    error: '/error',
    signIn: '/login',
  },
  providers: [
    CredentialsProvider({
      async authorize(credentials, req) {
        const channelToImpersonate = Math.trunc(Number(credentials?.channelToImpersonate ?? '0'))
        if (!channelToImpersonate) {
          captureException(new Error('Invalid channel ID'))
          throw new Error('ACCESS_DENIED')
        }

        const token = await readSessionToken(
          cookieHeader.safeParse(req.headers?.cookie).data,
          channelToImpersonate,
        )
        const currentLoggedInUserId = token?.id
        if (currentLoggedInUserId === undefined || currentLoggedInUserId === '') {
          captureException(new Error('Invalid session token'))
          throw new Error('ACCESS_DENIED')
        }

        const managerId = await requireUnbannedManager(token)

        const tokens = await getTwitchTokens(currentLoggedInUserId)
        if ('error' in tokens) {
          throw twitchCheckError(tokens.signInAgain === true)
        }

        const isAdmin = await prisma.user.findFirst({
          where: {
            admin: {
              role: 'admin',
            },
            id: currentLoggedInUserId,
          },
        })

        if (!isAdmin) {
          await requireTwitchModerator(tokens, currentLoggedInUserId, channelToImpersonate)
        }

        const userToImpersonate = await prisma.account.findFirst({
          select: {
            userId: true,
          },
          where: {
            providerAccountId: `${channelToImpersonate}`,
          },
        })

        if (!userToImpersonate) {
          captureException(new Error('Channel not found'), {
            extra: {
              channelToImpersonate,
              userId: currentLoggedInUserId,
            },
          })
          throw new Error('ACCESS_DENIED')
        }

        if (!isAdmin) {
          // Check to make sure they're an approved moderator for this user
          const moderator = await prisma.approvedModerator.findFirst({
            select: {
              createdAt: true,
              moderatorChannelId: true,
            },
            where: {
              moderatorChannelId: Math.trunc(Number(token?.twitchId ?? '0')),
              userId: userToImpersonate.userId,
            },
          })

          if (!moderator) {
            captureException(new Error('NOT_APPROVED'), {
              extra: {
                channelToImpersonate,
                userId: currentLoggedInUserId,
              },
            })
            throw new Error('NOT_APPROVED')
          }
        }

        const data = await prisma.account.findUnique({
          select: {
            user: true,
          },
          where: {
            providerAccountId: `${channelToImpersonate}`,
          },
        })

        if (!data) {
          captureException(new Error('Channel not found'), {
            extra: {
              channelToImpersonate,
              userId: currentLoggedInUserId,
            },
          })
          throw new Error('ACCESS_DENIED')
        }

        return { ...data?.user, managerId }
      },
      credentials: {
        channelToImpersonate: {
          label: 'Channel ID',
          placeholder: '1234',
          type: 'text',
        },
      },
      id: 'impersonate',
      name: 'impersonate',
    }),
    TwitchProvider({
      allowDangerousEmailAccountLinking: true,
      authorization: {
        params: {
          scope: defaultScopes,
        },
      },
      clientId,
      clientSecret,
      // Twitch OIDC's `preferred_username` is the *display* name (uppercase,
      // may be Unicode). The lowercase login that chat/Helix require is only
      // available via /helix/users. Fetching it here means the User row is
      // created with the correct `name` and `displayName` from the first
      // INSERT — eliminating the window where the backend's twitch-events
      // watcher had to retroactively fix the row.
      //
      // The release runs before NextAuth creates or updates the row, so a
      // login recycled from a deleted Twitch account doesn't fail the
      // unique constraints on users.name and users.displayName.
      async profile(profile, tokens) {
        const claims = parseTwitchProfile(profile)
        if (!claims) {
          throw new Error('Invalid Twitch profile')
        }
        const user = await twitchHelixProfile(claims, tokens.access_token ?? '')
        await releaseRecycledTwitchLogin(user)
        return user
      },
    }),
  ],
  session: {
    // 3 days in seconds
    maxAge: 3 * 24 * 60 * 60,
    strategy: 'jwt',
  },
}
