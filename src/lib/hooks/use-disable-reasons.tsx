import type { DisableReason } from '@prisma/client'

type DisableMetadata = Record<string, string | undefined>

const chatPermissionDetails = (metadata?: DisableMetadata) => {
  switch (metadata?.drop_reason ?? '') {
    case 'followers_only_mode': {
      return {
        action: 'Make Dotabod a moderator or disable followers-only mode',
        description:
          'Dotabod cannot send messages because your channel is in followers-only mode and the bot is not a moderator.',
      }
    }
    case 'user_warned': {
      return {
        action: 'The Dotabod bot account needs to acknowledge its warning in your Twitch channel',
        description:
          'Dotabod cannot send messages because the bot account is currently warned and must acknowledge the warning first.',
      }
    }
    case 'banned_phone_alias': {
      return {
        action: "Unban the Dotabod bot's phone number in your Twitch channel moderation settings",
        description:
          "Dotabod cannot send messages because the bot's phone number is banned from your channel.",
      }
    }
    default: {
      return {
        action: 'Check your channel settings and ensure Dotabod has proper permissions',
        description: `Dotabod cannot send messages due to: ${metadata?.drop_reason_message ?? 'chat permission restrictions'}.`,
      }
    }
  }
}

const accountSharingDetails = (metadata?: DisableMetadata): Explanation => ({
  action: 'Use !clearsharing to reset, but ensure only one person has the Dotabod GSI config file',
  description:
    (metadata?.blocked_steam32_id ?? '') === ''
      ? 'Multiple Steam accounts are sending game data to this stream. Additional accounts are blocked to prevent conflicts.'
      : `Multiple people are using Dotabod GSI files for this stream. Steam account "${metadata?.account_name ?? 'Unknown'}" was blocked to prevent conflicts. Only the first account per stream is allowed.`,
  severity: 'high',
  title: 'Multiple Steam accounts detected',
})

interface Explanation {
  action: string
  description: string
  severity: 'high' | 'medium' | 'low'
  title: string
}

const genericExplanation: Explanation = {
  action: 'Check your settings or contact support',
  description: 'This feature has been automatically disabled.',
  severity: 'medium',
  title: 'Feature disabled',
}

const staticExplanations = {
  BOT_BANNED: {
    action: 'Unban the Dotabod bot in your Twitch moderation settings',
    description: 'The Dotabod bot has been banned from your Twitch channel.',
    severity: 'high',
    title: 'Bot is banned',
  },
  CACHE_CLEARED: genericExplanation,
  GAME_STATE: genericExplanation,
  INVALID_TOKEN: {
    action: 'Refresh your connection in settings',
    description: 'Your Twitch authentication has expired and needs to be refreshed.',
    severity: 'high',
    title: 'Authentication expired',
  },
  RANK_RESTRICTION: genericExplanation,
  STREAM_OFFLINE: {
    action: 'Start streaming to re-enable',
    description: 'This feature only works when you are streaming live on Twitch.',
    severity: 'low',
    title: 'Stream is offline',
  },
  TOKEN_REVOKED: {
    action: 'Reconnect your Twitch account',
    description:
      "You removed Dotabod's access to your Twitch account. Please reconnect to restore functionality.",
    severity: 'high',
    title: 'App permissions revoked',
  },
} satisfies Partial<Record<DisableReason, Explanation>>

export const getDisableReasonExplanation = (
  reason: DisableReason,
  metadata?: DisableMetadata,
): Explanation => {
  if (reason === 'ACCOUNT_SHARING') {
    return accountSharingDetails(metadata)
  }
  const details = metadata ?? {}
  if (reason === 'API_ERROR') {
    return {
      action: 'Contact support if this persists',
      description: `Failed to communicate with ${details.api_endpoint ?? 'external service'}: ${details.error_message ?? 'Unknown error'}`,
      severity: 'medium',
      title: 'API error occurred',
    }
  }
  if (reason === 'CHAT_PERMISSION_DENIED') {
    return {
      ...chatPermissionDetails(metadata),
      severity: 'high',
      title: 'Chat permission denied',
    }
  }
  if (reason === 'MANUAL_DISABLE') {
    return {
      action: 'Use !enable command to re-enable',
      description: `Dotabod was disabled by ${details.disabled_by ?? 'a moderator'} using the ${details.command ?? '!disable'} command.`,
      severity: 'medium',
      title: 'Manually disabled',
    }
  }
  if (reason === 'SUBSCRIPTION_INSUFFICIENT') {
    return {
      action: `Upgrade to ${details.required_tier ?? 'Pro'}`,
      description: `This feature requires a ${details.required_tier ?? 'Pro'} subscription. Your current tier is ${details.current_tier ?? 'Free'}.`,
      severity: 'medium',
      title: 'Subscription required',
    }
  }
  return Object.hasOwn(staticExplanations, reason) ? staticExplanations[reason] : genericExplanation
}
