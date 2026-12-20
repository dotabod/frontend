import { SubscriptionStatus, SubscriptionTier, TransactionType } from '@prisma/client'
import type { Prisma, Subscription } from '@prisma/client'

import type { StatusInfo } from '@/components/Subscription/types'
import prisma from '@/lib/db'
import type { defaultSettings, SettingKeys } from '@/lib/default-settings'
import { formatDate } from '@/utils/format-date'

export interface BillingSummaryInfo {
  headline: string
  description: string
  planLabel: string
  statusLabel: string
  nextStepLabel: string
  nextStepValue: string
  tone: StatusInfo['type']
  canManageInStripe: boolean
  portalButtonLabel: string
  portalSummaryLabel: string
  portalHelpText: string
  creditMessage?: string
}

// Add type safety for chatters
type ChatterKeys = keyof typeof defaultSettings.chatters
export type ChatterSettingKeys = `chatters.${ChatterKeys}`

export const SUBSCRIPTION_TIERS = SubscriptionTier

export type SubscriptionRow = Subscription

const TIER_LEVELS: Record<SubscriptionTier, number> = {
  [SUBSCRIPTION_TIERS.FREE]: 0,
  [SUBSCRIPTION_TIERS.PRO]: 1,
}

const PRICE_PERIODS = {
  ANNUAL: 'annual',
  LIFETIME: 'lifetime',
  MONTHLY: 'monthly',
} as const

export type PricePeriod = (typeof PRICE_PERIODS)[keyof typeof PRICE_PERIODS]

export const FEATURE_TIERS: Record<SettingKeys | ChatterSettingKeys, SubscriptionTier> = {
  aegis: SUBSCRIPTION_TIERS.PRO,
  autoCommandsOnMatchStart: SUBSCRIPTION_TIERS.PRO,
  autoOptInNewFeatures: SUBSCRIPTION_TIERS.FREE,
  autoTranslate: SUBSCRIPTION_TIERS.PRO,
  battlepass: SUBSCRIPTION_TIERS.PRO,
  bets: SUBSCRIPTION_TIERS.PRO,
  betsInfo: SUBSCRIPTION_TIERS.PRO,
  chatter: SUBSCRIPTION_TIERS.FREE,
  chatters: SUBSCRIPTION_TIERS.FREE,
  'chatters.bounties': SUBSCRIPTION_TIERS.FREE,
  'chatters.commandsReady': SUBSCRIPTION_TIERS.FREE,
  'chatters.dotapatch': SUBSCRIPTION_TIERS.FREE,
  'chatters.firstBloodDeath': SUBSCRIPTION_TIERS.PRO,
  'chatters.killstreak': SUBSCRIPTION_TIERS.FREE,
  'chatters.matchOutcome': SUBSCRIPTION_TIERS.FREE,
  'chatters.midas': SUBSCRIPTION_TIERS.PRO,
  'chatters.neutralItems': SUBSCRIPTION_TIERS.PRO,
  'chatters.noTp': SUBSCRIPTION_TIERS.FREE,
  'chatters.passiveDeath': SUBSCRIPTION_TIERS.PRO,
  'chatters.pause': SUBSCRIPTION_TIERS.FREE,
  'chatters.powerTreads': SUBSCRIPTION_TIERS.PRO,
  'chatters.roshDeny': SUBSCRIPTION_TIERS.PRO,
  'chatters.roshPickup': SUBSCRIPTION_TIERS.PRO,
  'chatters.roshanKilled': SUBSCRIPTION_TIERS.PRO,
  'chatters.smoke': SUBSCRIPTION_TIERS.FREE,
  'chatters.tip': SUBSCRIPTION_TIERS.FREE,
  commandAPM: SUBSCRIPTION_TIERS.FREE,
  commandAghs: SUBSCRIPTION_TIERS.FREE,
  commandAvg: SUBSCRIPTION_TIERS.FREE,
  commandBeta: SUBSCRIPTION_TIERS.FREE,
  commandBuilds: SUBSCRIPTION_TIERS.FREE,
  commandCommands: SUBSCRIPTION_TIERS.FREE,
  commandCount: SUBSCRIPTION_TIERS.FREE,
  commandDelay: SUBSCRIPTION_TIERS.PRO,
  commandDisable: SUBSCRIPTION_TIERS.FREE,
  commandDotabod: SUBSCRIPTION_TIERS.FREE,
  commandDotabuff: SUBSCRIPTION_TIERS.FREE,
  commandFixdbl: SUBSCRIPTION_TIERS.FREE,
  commandFixparty: SUBSCRIPTION_TIERS.FREE,
  commandFriends: SUBSCRIPTION_TIERS.FREE,
  commandGM: SUBSCRIPTION_TIERS.PRO,
  commandGPM: SUBSCRIPTION_TIERS.FREE,
  commandGeo: SUBSCRIPTION_TIERS.PRO,
  commandHero: SUBSCRIPTION_TIERS.PRO,
  commandInnate: SUBSCRIPTION_TIERS.FREE,
  commandItems: SUBSCRIPTION_TIERS.PRO,
  commandLG: SUBSCRIPTION_TIERS.PRO,
  commandLGS: SUBSCRIPTION_TIERS.FREE,
  commandLastFm: SUBSCRIPTION_TIERS.PRO,
  commandLocale: SUBSCRIPTION_TIERS.FREE,
  commandLost: SUBSCRIPTION_TIERS.PRO,
  commandMatch: SUBSCRIPTION_TIERS.FREE,
  commandMmr: SUBSCRIPTION_TIERS.FREE,
  commandModsonly: SUBSCRIPTION_TIERS.FREE,
  commandMute: SUBSCRIPTION_TIERS.FREE,
  commandNP: SUBSCRIPTION_TIERS.PRO,
  commandOnline: SUBSCRIPTION_TIERS.FREE,
  commandOnly: SUBSCRIPTION_TIERS.PRO,
  commandOpendota: SUBSCRIPTION_TIERS.FREE,
  commandPing: SUBSCRIPTION_TIERS.FREE,
  commandPleb: SUBSCRIPTION_TIERS.FREE,
  commandProfile: SUBSCRIPTION_TIERS.PRO,
  commandRanked: SUBSCRIPTION_TIERS.FREE,
  commandRecent: SUBSCRIPTION_TIERS.PRO,
  commandRefresh: SUBSCRIPTION_TIERS.FREE,
  commandResetwl: SUBSCRIPTION_TIERS.FREE,
  commandRosh: SUBSCRIPTION_TIERS.PRO,
  commandSet: SUBSCRIPTION_TIERS.FREE,
  commandSetdelay: SUBSCRIPTION_TIERS.PRO,
  commandSetmmr: SUBSCRIPTION_TIERS.FREE,
  commandShard: SUBSCRIPTION_TIERS.FREE,
  commandSmurfs: SUBSCRIPTION_TIERS.PRO,
  commandSpectators: SUBSCRIPTION_TIERS.FREE,
  commandStats: SUBSCRIPTION_TIERS.PRO,
  commandSteam: SUBSCRIPTION_TIERS.FREE,
  commandStreamers: SUBSCRIPTION_TIERS.FREE,
  commandSuggestions: SUBSCRIPTION_TIERS.FREE,
  commandTest: SUBSCRIPTION_TIERS.FREE,
  commandToday: SUBSCRIPTION_TIERS.PRO,
  commandUnresolved: SUBSCRIPTION_TIERS.PRO,
  commandVersion: SUBSCRIPTION_TIERS.FREE,
  commandWL: SUBSCRIPTION_TIERS.FREE,
  commandWinProbability: SUBSCRIPTION_TIERS.PRO,
  commandWon: SUBSCRIPTION_TIERS.PRO,
  commandXPM: SUBSCRIPTION_TIERS.FREE,
  cosmeticsAnnounce: SUBSCRIPTION_TIERS.FREE,
  crypto_payment_interest: SUBSCRIPTION_TIERS.FREE,
  customMmr: SUBSCRIPTION_TIERS.PRO,
  disableAutoClipping: SUBSCRIPTION_TIERS.FREE,
  discardZeroBets: SUBSCRIPTION_TIERS.PRO,
  lastFmOverlay: SUBSCRIPTION_TIERS.PRO,
  lastFmRefreshRate: SUBSCRIPTION_TIERS.PRO,
  lastFmUsername: SUBSCRIPTION_TIERS.PRO,
  livePolls: SUBSCRIPTION_TIERS.PRO,
  'minimap-blocker': SUBSCRIPTION_TIERS.FREE,
  'minimap-opacity': SUBSCRIPTION_TIERS.PRO,
  'minimap-simple': SUBSCRIPTION_TIERS.PRO,
  'minimap-xl': SUBSCRIPTION_TIERS.FREE,
  minimapRight: SUBSCRIPTION_TIERS.PRO,
  mmr: SUBSCRIPTION_TIERS.FREE,
  'mmr-tracker': SUBSCRIPTION_TIERS.FREE,
  notablePlayersOverlay: SUBSCRIPTION_TIERS.PRO,
  notablePlayersOverlayFlags: SUBSCRIPTION_TIERS.PRO,
  notablePlayersOverlayFlagsCmd: SUBSCRIPTION_TIERS.PRO,
  'obs-dc': SUBSCRIPTION_TIERS.PRO,
  'obs-minimap': SUBSCRIPTION_TIERS.PRO,
  'obs-picks': SUBSCRIPTION_TIERS.PRO,
  'obs-scene-switcher': SUBSCRIPTION_TIERS.PRO,
  obsServerPassword: SUBSCRIPTION_TIERS.PRO,
  obsServerPort: SUBSCRIPTION_TIERS.PRO,
  'only-block-ranked': SUBSCRIPTION_TIERS.PRO,
  onlyParty: SUBSCRIPTION_TIERS.PRO,
  'picks-blocker': SUBSCRIPTION_TIERS.PRO,
  queueBlocker: SUBSCRIPTION_TIERS.PRO,
  queueBlockerFindMatch: SUBSCRIPTION_TIERS.PRO,
  queueBlockerFindMatchText: SUBSCRIPTION_TIERS.PRO,
  rankOnly: SUBSCRIPTION_TIERS.PRO,
  rosh: SUBSCRIPTION_TIERS.PRO,
  showRankImage: SUBSCRIPTION_TIERS.FREE,
  showRankLeader: SUBSCRIPTION_TIERS.FREE,
  showRankMmr: SUBSCRIPTION_TIERS.FREE,
  smokeActivated: SUBSCRIPTION_TIERS.FREE,
  streamDelay: SUBSCRIPTION_TIERS.PRO,
  streamersAnnounce: SUBSCRIPTION_TIERS.PRO,
  streamersNpSuffix: SUBSCRIPTION_TIERS.PRO,
  tellChatBets: SUBSCRIPTION_TIERS.PRO,
  tellChatNewMMR: SUBSCRIPTION_TIERS.FREE,
  translateOnOverlay: SUBSCRIPTION_TIERS.PRO,
  translationLanguage: SUBSCRIPTION_TIERS.PRO,
  winProbabilityOverlay: SUBSCRIPTION_TIERS.PRO,
  winProbabilityOverlayIntervalMinutes: SUBSCRIPTION_TIERS.PRO,
  wlStatsDays: SUBSCRIPTION_TIERS.FREE,
  wlStatsStartDate: SUBSCRIPTION_TIERS.FREE,
} as const

export type FeatureTier = keyof typeof FEATURE_TIERS

// Add new mapping for generic features
export const GENERIC_FEATURE_TIERS = {
  auto7TV: SUBSCRIPTION_TIERS.PRO,
  autoInstaller: SUBSCRIPTION_TIERS.FREE,
  autoModerator: SUBSCRIPTION_TIERS.PRO,
  autoOBS: SUBSCRIPTION_TIERS.PRO,
  managers: SUBSCRIPTION_TIERS.PRO,
} as const

export type GenericFeature = keyof typeof GENERIC_FEATURE_TIERS

const requiredTiers = { ...FEATURE_TIERS, ...GENERIC_FEATURE_TIERS }

export const getRequiredTier = function getRequiredTier(
  feature?: FeatureTier | GenericFeature,
): SubscriptionTier {
  if (feature === undefined || !Object.hasOwn(requiredTiers, feature)) {
    return SUBSCRIPTION_TIERS.PRO
  }
  return requiredTiers[feature]
}

export const GRACE_PERIOD_END = new Date('2025-04-30T23:59:59.999Z')

export const isInGracePeriod = function isInGracePeriod(): boolean {
  return new Date() < GRACE_PERIOD_END
}

export const isSubscriptionActive = function isSubscriptionActive(
  subscription: { status: SubscriptionStatus | null | undefined } | null,
): boolean {
  return (
    subscription?.status === SubscriptionStatus.TRIALING ||
    subscription?.status === SubscriptionStatus.ACTIVE
  )
}

export const canAccessFeature = function canAccessFeature(
  feature: FeatureTier | GenericFeature,
  subscription: Partial<SubscriptionRow> | null,
) {
  const requiredTier = getRequiredTier(feature)
  const hasSufficientTier =
    subscription?.tier !== undefined && TIER_LEVELS[subscription.tier] >= TIER_LEVELS[requiredTier]
  const hasPaidAccess = hasSufficientTier && isSubscriptionActive({ status: subscription?.status })

  return {
    hasAccess: isInGracePeriod() || requiredTier === SUBSCRIPTION_TIERS.FREE || hasPaidAccess,
    requiredTier,
  }
}

// Single source of truth for "is this a PayPal-backed subscription". The
// Subscription id reflects the CURRENT provider (migrating to Stripe replaces
// The `paypal_` id), so when an id is present it is authoritative and stale
// `paymentProvider` metadata can't misclassify the row. Metadata is only a
// Fallback for records that have no subscription id yet.
export const isPaypalSubscription = function isPaypalSubscription(
  subscription: { metadata?: unknown; stripeSubscriptionId?: string | null } | null | undefined,
): boolean {
  if (!subscription) {
    return false
  }
  const { stripeSubscriptionId, metadata } = subscription
  if (
    stripeSubscriptionId !== undefined &&
    stripeSubscriptionId !== null &&
    stripeSubscriptionId !== ''
  ) {
    return stripeSubscriptionId.startsWith('paypal_')
  }
  return (
    metadata instanceof Object &&
    !Array.isArray(metadata) &&
    'paymentProvider' in metadata &&
    metadata.paymentProvider === 'paypal'
  )
}

interface SubscriptionPriceId {
  tier: SubscriptionTier
  monthly: string
  annual: string
  lifetime: string
}

// Add gift subscription price IDs
export const GIFT_PRICE_IDS: SubscriptionPriceId[] = [
  {
    annual: '',
    lifetime: '',
    // Can only gift monthly for now
    monthly: process.env.NEXT_PUBLIC_STRIPE_CREDIT_PRICE_ID ?? '',
    tier: SUBSCRIPTION_TIERS.PRO,
  },
]

const PRICE_IDS: SubscriptionPriceId[] = [
  {
    annual: process.env.NEXT_PUBLIC_STRIPE_PRO_ANNUAL_PRICE_ID ?? '',
    lifetime: process.env.NEXT_PUBLIC_STRIPE_PRO_LIFETIME_PRICE_ID ?? '',
    monthly: process.env.NEXT_PUBLIC_STRIPE_PRO_MONTHLY_PRICE_ID ?? '',
    tier: SUBSCRIPTION_TIERS.PRO,
  },
]

// Crypto pays against the same Stripe prices as card payments, so this is an
// Alias of PRICE_IDS rather than a duplicated literal.
export const CRYPTO_PRICE_IDS: SubscriptionPriceId[] = PRICE_IDS

export const getPriceId = function getPriceId(
  tier: Exclude<SubscriptionTier, typeof SUBSCRIPTION_TIERS.FREE>,
  period: PricePeriod,
  payWithCrypto: boolean,
): string {
  const priceList = payWithCrypto ? CRYPTO_PRICE_IDS : PRICE_IDS
  const price = priceList.find((p) => p.tier === tier)
  if (!price) {
    throw new Error(`No price found for tier ${tier}`)
  }
  if (period === 'monthly') {
    return price.monthly
  }
  if (period === 'annual') {
    return price.annual
  }
  return price.lifetime
}

export const getCurrentPeriod = function getCurrentPeriod(priceId?: string | null): PricePeriod {
  if (priceId === undefined || priceId === null || priceId === '') {
    return 'monthly'
  }

  // Check both regular and gift price IDs (CRYPTO_PRICE_IDS aliases PRICE_IDS)
  const allPriceIds = [...PRICE_IDS, ...GIFT_PRICE_IDS]

  if (allPriceIds.some((price) => price.monthly === priceId)) {
    return 'monthly'
  }
  if (allPriceIds.some((price) => price.annual === priceId)) {
    return 'annual'
  }
  if (allPriceIds.some((price) => price.lifetime === priceId)) {
    return 'lifetime'
  }

  // Default to monthly if no match found
  return 'monthly'
}

const getPlanLabel = function getPlanLabel(
  tier?: SubscriptionTier | null,
  stripePriceId?: string | null,
  transactionType?: string | null,
): string {
  if (transactionType === TransactionType.LIFETIME) {
    return 'Pro Lifetime'
  }

  if (!tier || tier === SubscriptionTier.FREE) {
    return 'Free'
  }

  const period = getCurrentPeriod(stripePriceId)
  const prettyPeriod = period.charAt(0).toUpperCase() + period.slice(1)
  return `${tier.charAt(0)}${tier.slice(1).toLowerCase()} ${prettyPeriod}`
}

// Validation
// If (PRICE_IDS.some((price) => !price.monthly || !price.annual || !price.lifetime)) {
//   Throw new Error(
//     `Missing required Stripe price IDs in environment variables, found: ${PRICE_IDS.filter(
//       (price) => !price.monthly || !price.annual || !price.lifetime,
//     )}`,
//   )
// }

export const getSubscription = async function getSubscription(
  userId: string,
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prisma

  // Find all active subscriptions for the user
  const subscriptions = await db.subscription.findMany({
    orderBy: [
      // Prioritize active status first
      { status: 'asc' },
      // Then prioritize lifetime subscriptions
      { transactionType: 'desc' },
      // Then most recent
      { createdAt: 'desc' },
    ],
    select: {
      cancelAtPeriodEnd: true,
      createdAt: true,
      currentPeriodEnd: true,
      giftDetails: {
        select: {
          giftMessage: true,
          giftQuantity: true,
          giftType: true,
          senderName: true,
        },
      },
      id: true,
      isGift: true,
      metadata: true,
      status: true,
      stripeCustomerId: true,
      stripePriceId: true,
      stripeSubscriptionId: true,
      tier: true,
      transactionType: true,
    },
    where: {
      OR: [
        // Active or trialing subscriptions - exclude gift markers
        {
          isGift: false,
          status: {
            in: [
              SubscriptionStatus.ACTIVE,
              SubscriptionStatus.TRIALING,
              SubscriptionStatus.PAST_DUE,
            ],
          },
        },
        // Include lifetime subscriptions that are not canceled
        {
          status: { in: [SubscriptionStatus.ACTIVE] },
          transactionType: 'LIFETIME',
        },
      ],
      userId,
    },
  })

  // Prioritize active or trialing subscriptions
  const activeSubscription = subscriptions.find(
    (sub) => isSubscriptionActive(sub) && Boolean(sub.stripeSubscriptionId),
  )

  if (activeSubscription) {
    return activeSubscription
  }

  // If no active subscription found, check if we should create a virtual subscription
  // If no subscriptions found
  if (subscriptions.length === 0) {
    // Handle grace period
    if (isInGracePeriod()) {
      return {
        cancelAtPeriodEnd: true,
        createdAt: new Date(),
        currentPeriodEnd: GRACE_PERIOD_END,
        giftDetails: null,
        isGift: false,
        // Specifically mark as grace period virtual subscription
        isGracePeriodVirtual: true,
        // Mark as virtual subscription for grace period
        isVirtual: true,
        status: SubscriptionStatus.TRIALING,
        stripeCustomerId: '',
        stripePriceId: '',
        stripeSubscriptionId: null,
        tier: SUBSCRIPTION_TIERS.PRO,
        transactionType: TransactionType.RECURRING,
      }
    }

    return null
  }

  // Return the first subscription (based on our ordering)
  return subscriptions[0]
}

export const calculateSavings = function calculateSavings(
  monthlyPrice: string,
  annualPrice: string,
): number {
  const monthly = Number(monthlyPrice.replace('$', '')) * 12
  const annual = Number(annualPrice.replace('$', ''))
  return Math.round(((monthly - annual) / monthly) * 100)
}

export const gracePeriodPrettyDate = formatDate(GRACE_PERIOD_END)

const activeStatusInfo = function activeStatusInfo(
  currentPeriodEnd: Date | null | undefined,
  cancelAtPeriodEnd: boolean,
  endDate: string,
): StatusInfo {
  if (!cancelAtPeriodEnd) {
    return {
      badge: 'gold',
      message: currentPeriodEnd ? `Renews on ${endDate}` : 'Active subscription',
      type: 'success',
    }
  }
  if (currentPeriodEnd) {
    const daysRemaining = Math.ceil(
      (new Date(currentPeriodEnd).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
    )
    if (daysRemaining <= 10) {
      return {
        badge: 'red',
        message: `Ending in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`,
        type: 'warning',
      }
    }
  }
  return { badge: 'gold', message: `Subscription ends on ${endDate}`, type: 'info' }
}

export const getSubscriptionStatusInfo = function getSubscriptionStatusInfo(
  status: SubscriptionStatus | null | undefined,
  cancelAtPeriodEnd = false,
  currentPeriodEnd?: Date | null,
  transactionType?: string | null,
  stripeSubscriptionId?: string | null,
): StatusInfo | null {
  // Check for lifetime subscription first (highest priority)
  if (
    transactionType === 'LIFETIME' ||
    (status === SubscriptionStatus.ACTIVE &&
      currentPeriodEnd &&
      currentPeriodEnd.getFullYear() > 2090)
  ) {
    return {
      badge: 'default',
      message: 'Lifetime access',
      type: 'success',
    }
  }

  // Lifetime access was handled above. A grace-period grant has no paid subscription ID.
  if (isInGracePeriod() && (stripeSubscriptionId ?? '') === '') {
    return {
      badge: 'gold',
      message: `Free Pro access until ${gracePeriodPrettyDate}`,
      type: 'info',
    }
  }

  if (!status) {
    return null
  }

  const endDate = currentPeriodEnd ? formatDate(currentPeriodEnd) : 'unknown'

  switch (status) {
    case SubscriptionStatus.TRIALING: {
      return {
        badge: 'gold',
        message: cancelAtPeriodEnd ? `Trial ends on ${endDate}` : `Trial access until ${endDate}`,
        type: 'info',
      }
    }
    case SubscriptionStatus.ACTIVE: {
      return activeStatusInfo(currentPeriodEnd, cancelAtPeriodEnd, endDate)
    }
    case SubscriptionStatus.PAST_DUE: {
      return {
        badge: 'red',
        message: 'Payment failed - update payment method to avoid cancellation',
        type: 'error',
      }
    }
    case SubscriptionStatus.INCOMPLETE: {
      return {
        badge: 'red',
        message: 'Payment incomplete',
        type: 'warning',
      }
    }
    case SubscriptionStatus.INCOMPLETE_EXPIRED: {
      return {
        badge: 'red',
        message: 'Payment expired',
        type: 'error',
      }
    }
    case SubscriptionStatus.CANCELED: {
      return {
        badge: 'default',
        message: 'Subscription canceled',
        type: 'info',
      }
    }
    case SubscriptionStatus.UNPAID: {
      return {
        badge: 'red',
        message: 'Payment required',
        type: 'error',
      }
    }
    case SubscriptionStatus.PAUSED: {
      return {
        badge: 'default',
        message: 'Subscription paused',
        type: 'warning',
      }
    }
    default: {
      return null
    }
  }
}

const noBillingProfile = 'There is no Stripe billing profile attached to this account.'
const supportLabel = 'Contact support'
const portalButtonLabel = 'Open billing portal'
const choosePlanLabel = 'Choose a Pro plan below'

const portalDetails = function portalDetails(
  hasStripeCustomer: boolean,
  helpText: string,
  unavailableText = noBillingProfile,
) {
  return {
    canManageInStripe: hasStripeCustomer,
    portalHelpText: hasStripeCustomer ? helpText : unavailableText,
    portalSummaryLabel: hasStripeCustomer
      ? 'Manage billing in Stripe'
      : 'No Stripe billing profile',
  }
}

const getCreditMessage = function getCreditMessage(
  balance?: number,
  formatted?: string,
): string | undefined {
  if ((balance ?? 0) > 0 && formatted !== undefined && formatted !== '') {
    return `${formatted} credit will be applied automatically to your next eligible charge.`
  }
  return undefined
}

const inactiveBillingSummary = function inactiveBillingSummary({
  creditMessage,
  hasCreditBalance,
  hasStripeCustomer,
  planLabel,
  status,
}: {
  creditMessage?: string
  hasCreditBalance: boolean
  hasStripeCustomer: boolean
  planLabel: string
  status: SubscriptionStatus | null | undefined
}): BillingSummaryInfo {
  if (status === SubscriptionStatus.CANCELED) {
    return {
      creditMessage,
      description:
        'Your access has ended. If you want Pro features back, choose a plan below to resubscribe.',
      headline: 'Your subscription has been canceled',
      nextStepLabel: 'Next step',
      nextStepValue: hasCreditBalance
        ? 'Use your available credit on a new Pro plan'
        : choosePlanLabel,
      planLabel,
      portalButtonLabel,
      ...portalDetails(
        hasStripeCustomer,
        'Stripe still has your invoices and previous payment details on file.',
      ),
      statusLabel: 'Canceled',
      tone: 'info',
    }
  }

  if (status === SubscriptionStatus.INCOMPLETE) {
    return {
      creditMessage,
      description:
        'Your subscription was not fully set up because the initial payment did not go through. Update your payment method to activate it.',
      headline: 'Your payment is incomplete',
      nextStepLabel: 'Next step',
      nextStepValue: hasStripeCustomer ? 'Update your payment method in Stripe' : supportLabel,
      planLabel,
      portalButtonLabel: 'Update payment method',
      ...portalDetails(
        hasStripeCustomer,
        'Use Stripe to update your payment method and complete the subscription setup.',
      ),
      statusLabel: 'Incomplete',
      tone: 'warning',
    }
  }

  if (status === SubscriptionStatus.INCOMPLETE_EXPIRED) {
    return {
      creditMessage,
      description:
        'The initial payment window passed without a successful charge and the subscription was closed. Start a new subscription below.',
      headline: 'Your subscription setup expired',
      nextStepLabel: 'Next step',
      nextStepValue: choosePlanLabel,
      planLabel,
      portalButtonLabel,
      ...portalDetails(
        hasStripeCustomer,
        'Stripe still has your previous payment details on file.',
      ),
      statusLabel: 'Expired',
      tone: 'error',
    }
  }

  if (status === SubscriptionStatus.UNPAID) {
    return {
      creditMessage,
      description:
        'An outstanding invoice needs to be settled to restore Pro access. Update your payment method in Stripe.',
      headline: 'Your invoice is unpaid',
      nextStepLabel: 'Next step',
      nextStepValue: hasStripeCustomer ? 'Pay outstanding invoice in Stripe' : supportLabel,
      planLabel,
      portalButtonLabel: 'Pay invoice',
      ...portalDetails(
        hasStripeCustomer,
        'Use Stripe to pay the outstanding invoice or update your payment method.',
      ),
      statusLabel: 'Unpaid',
      tone: 'error',
    }
  }

  if (status === SubscriptionStatus.PAUSED) {
    return {
      creditMessage,
      description:
        'Pro features are not active while your subscription is paused. Resume your subscription in Stripe when you are ready.',
      headline: 'Your subscription is paused',
      nextStepLabel: 'Next step',
      nextStepValue: hasStripeCustomer ? 'Resume subscription in Stripe' : supportLabel,
      planLabel,
      portalButtonLabel: 'Resume subscription',
      ...portalDetails(
        hasStripeCustomer,
        'Use Stripe to resume your subscription or update your billing details.',
      ),
      statusLabel: 'Paused',
      tone: 'warning',
    }
  }

  return {
    canManageInStripe: hasStripeCustomer,
    creditMessage,
    description:
      'Upgrade when you are ready. The available plans below are where you can start, change, or resume a paid subscription.',
    headline: 'You are on the Free plan',
    nextStepLabel: 'Next step',
    nextStepValue: hasCreditBalance ? 'Use your available credit on a Pro plan' : choosePlanLabel,
    planLabel,
    portalButtonLabel,
    portalHelpText: hasStripeCustomer
      ? 'If you had a previous subscription, Stripe still has your invoices and payment details.'
      : 'You will get a Stripe billing profile when you start a paid subscription.',
    portalSummaryLabel: hasStripeCustomer
      ? 'Manage billing in Stripe'
      : 'No Stripe billing profile yet',
    statusLabel: 'Free',
    tone: 'info',
  }
}

export const getBillingSummaryInfo = function getBillingSummaryInfo({
  status,
  cancelAtPeriodEnd = false,
  currentPeriodEnd,
  transactionType,
  stripeSubscriptionId,
  stripeCustomerId,
  stripePriceId,
  tier,
  inGracePeriod = false,
  creditBalance,
  formattedCreditBalance,
}: {
  status: SubscriptionStatus | null | undefined
  cancelAtPeriodEnd?: boolean
  currentPeriodEnd?: Date | null
  transactionType?: string | null
  stripeSubscriptionId?: string | null
  stripeCustomerId?: string | null
  stripePriceId?: string | null
  tier?: SubscriptionTier | null
  inGracePeriod?: boolean
  creditBalance?: number
  formattedCreditBalance?: string
}): BillingSummaryInfo {
  const statusInfo = getSubscriptionStatusInfo(
    status,
    cancelAtPeriodEnd,
    currentPeriodEnd,
    transactionType,
    stripeSubscriptionId,
  )

  const planLabel = getPlanLabel(tier, stripePriceId, transactionType)
  const endDate = currentPeriodEnd ? formatDate(currentPeriodEnd) : choosePlanLabel
  const hasSubscription = Boolean(stripeSubscriptionId)
  const hasStripeCustomer = Boolean(stripeCustomerId)
  const creditMessage = getCreditMessage(creditBalance, formattedCreditBalance)

  if (transactionType === TransactionType.LIFETIME) {
    return {
      canManageInStripe: false,
      creditMessage,
      description:
        'Your account is fully unlocked with no renewals, invoices, or cancellation steps to worry about.',
      headline: 'You have lifetime access to Dotabod Pro',
      nextStepLabel: 'Access',
      nextStepValue: 'Never expires',
      planLabel,
      portalButtonLabel,
      portalHelpText: 'Lifetime purchases do not need ongoing billing management.',
      portalSummaryLabel: 'No portal needed',
      statusLabel: 'Lifetime',
      tone: 'success',
    }
  }

  if (status === SubscriptionStatus.PAST_DUE) {
    return {
      creditMessage,
      description:
        'Update your payment method to keep access to Pro features and avoid cancellation.',
      headline: 'Your payment needs attention',
      nextStepLabel: 'Next step',
      nextStepValue: hasStripeCustomer ? 'Update your payment method in Stripe' : supportLabel,
      planLabel,
      portalButtonLabel: 'Update payment method',
      ...portalDetails(
        hasStripeCustomer,
        'Use Stripe to update your payment method, review invoices, or restart renewal.',
        'There is no Stripe billing profile attached to this access yet.',
      ),
      statusLabel: 'Payment issue',
      tone: 'error',
    }
  }

  if (status === SubscriptionStatus.TRIALING && hasSubscription) {
    return {
      creditMessage,
      description: cancelAtPeriodEnd
        ? 'Your access stays on until the trial ends. Open Stripe if you need to update payment details before billing starts.'
        : 'Your trial is active and your subscription will continue automatically unless you change it in Stripe.',
      headline: 'You are on a Pro trial',
      nextStepLabel: 'Trial ends',
      nextStepValue: endDate,
      planLabel,
      portalButtonLabel,
      ...portalDetails(
        hasStripeCustomer,
        'Use Stripe to update your payment method, download invoices, or cancel before renewal.',
        'You do not have a Stripe billing profile yet.',
      ),
      statusLabel: 'Trial',
      tone: 'info',
    }
  }

  if (inGracePeriod && !hasSubscription) {
    return {
      canManageInStripe: false,
      creditMessage,
      description:
        'You can use Pro features right now. Subscribe before the free access window ends if you want Pro to continue afterward.',
      headline: `You have complimentary Pro access until ${gracePeriodPrettyDate}`,
      nextStepLabel: 'Free access ends',
      nextStepValue: gracePeriodPrettyDate,
      planLabel: 'Pro Access',
      portalButtonLabel,
      portalHelpText: 'You will get a Stripe billing profile when you start a paid subscription.',
      portalSummaryLabel: 'No Stripe billing profile yet',
      statusLabel: 'Complimentary access',
      tone: 'info',
    }
  }

  if (status === SubscriptionStatus.ACTIVE && cancelAtPeriodEnd) {
    return {
      creditMessage,
      description:
        'You still have full access for the rest of the current billing period. Renew in Stripe if you want it to continue.',
      headline: 'Your Pro plan is scheduled to end',
      nextStepLabel: 'Access ends',
      nextStepValue: endDate,
      planLabel,
      portalButtonLabel,
      ...portalDetails(
        hasStripeCustomer,
        'Use Stripe to renew, update payment details, or review invoices.',
        'There is no Stripe billing profile attached to this access.',
      ),
      statusLabel: 'Ending',
      tone: statusInfo?.type ?? 'warning',
    }
  }

  if (status === SubscriptionStatus.ACTIVE) {
    return {
      creditMessage,
      description:
        'Everything is in good shape. If you need invoices, payment details, or cancellation options, Stripe handles that for you.',
      headline: 'Your Pro plan is active',
      nextStepLabel: 'Renews',
      nextStepValue: endDate,
      planLabel,
      portalButtonLabel,
      ...portalDetails(
        hasStripeCustomer,
        'Use Stripe to update payment methods, download invoices, or cancel renewal.',
        'There is no Stripe billing profile attached to this access.',
      ),
      statusLabel: 'Active',
      tone: 'success',
    }
  }

  return inactiveBillingSummary({
    creditMessage,
    hasCreditBalance: creditMessage !== undefined,
    hasStripeCustomer,
    planLabel,
    status,
  })
}

// Add new helper for determining tier
export const getSubscriptionTier = function getSubscriptionTier(
  priceId: string | null | undefined,
  status: SubscriptionStatus | null,
): SubscriptionTier {
  if (isSubscriptionActive({ status })) {
    if (priceId === null || priceId === undefined) {
      return SUBSCRIPTION_TIERS.PRO
    }

    // Check both regular and gift price IDs
    const allPriceIds = [...PRICE_IDS, ...GIFT_PRICE_IDS, ...CRYPTO_PRICE_IDS]

    const tierFromPrice = allPriceIds.find((price) =>
      [price.monthly, price.annual, price.lifetime].includes(priceId),
    )?.tier

    return tierFromPrice ?? SUBSCRIPTION_TIERS.FREE
  }

  return SUBSCRIPTION_TIERS.FREE
}

// Update the hasPaidSubscription check
export const hasPaidPlan = function hasPaidPlan(
  subscription: Partial<SubscriptionRow> | null,
): boolean {
  if (!subscription) {
    return false
  }

  // Check for lifetime subscription
  if (subscription.transactionType === 'LIFETIME') {
    return true
  }

  // Check for recurring subscription with Stripe ID
  return Boolean(subscription.stripeSubscriptionId)
}
