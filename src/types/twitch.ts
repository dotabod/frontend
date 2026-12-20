import { z } from 'zod'

// OAuth provider profiles are untrusted external input. Keep the Twitch-specific
// claims at this boundary rather than assuming NextAuth's generic Profile has them.
const twitchProfileSchema = z.object({
  email: z.string().optional(),
  picture: z.string().optional(),
  preferred_username: z.string().optional(),
  sub: z.string().optional(),
})

export type TwitchProfile = z.infer<typeof twitchProfileSchema>

export const parseTwitchProfile = function parseTwitchProfile(
  profile: Parameters<typeof twitchProfileSchema.safeParse>[0],
): TwitchProfile | undefined {
  return twitchProfileSchema.safeParse(profile).data
}

export const twitchRole = z.enum(['admin', 'user', 'chatter', 'bot'])
export type TwitchRole = z.infer<typeof twitchRole>

export interface TwitchUser {
  // Lowercase login as returned by /helix/users (e.g. "techleed"). Chat and
  // Helix endpoints all expect this form, NOT the OIDC `preferred_username`
  // which is actually the display name.
  name?: string | null
  // Rendered display name from /helix/users; may be Unicode (kanji etc.).
  displayName?: string | null
  email?: string | null
  image?: string | null
  id?: string
}
