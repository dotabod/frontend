import type * as prisma from '@prisma/client'

// Browser code can't import these from @prisma/client: a runtime import puts the whole Prisma
// browser runtime in the bundle. `satisfies` fails the typecheck when the schema adds, renames or
// removes a value.

/* oxlint-disable eslint/no-redeclare -- Each constant shares its name with its type, as Prisma's enums do. */

export const SubscriptionStatus = {
  ACTIVE: 'ACTIVE',
  CANCELED: 'CANCELED',
  INCOMPLETE: 'INCOMPLETE',
  INCOMPLETE_EXPIRED: 'INCOMPLETE_EXPIRED',
  PAST_DUE: 'PAST_DUE',
  PAUSED: 'PAUSED',
  TRIALING: 'TRIALING',
  UNPAID: 'UNPAID',
} as const satisfies typeof prisma.SubscriptionStatus
export type SubscriptionStatus = prisma.SubscriptionStatus

export const SubscriptionTier = {
  FREE: 'FREE',
  PRO: 'PRO',
} as const satisfies typeof prisma.SubscriptionTier
export type SubscriptionTier = prisma.SubscriptionTier

export const TransactionType = {
  LIFETIME: 'LIFETIME',
  RECURRING: 'RECURRING',
} as const satisfies typeof prisma.TransactionType
export type TransactionType = prisma.TransactionType
