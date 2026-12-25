import { Star } from 'lucide-react'
import Image from 'next/image'

import { isFeatureEnabled } from '@/lib/feature-flags'
import { SUBSCRIPTION_TIERS } from '@/utils/subscription'

export const plans = [
  {
    button: {
      href: `/dashboard/billing?plan=${SUBSCRIPTION_TIERS.FREE}`,
      label: 'Get started for free',
    },
    description: 'Start with MMR tracking, core overlays and chat commands.',
    featured: false,
    features: [
      'Automated setup (Dota 2)',
      'Multi-language support',
      'Win-loss record display overlay',
      'MMR tracking with each match',
      'Basic rank display with MMR',
      'Basic minimap blocker',
      'Basic game events in chat (kills, bounties, match outcome)',
      'Essential commands (!mmr, !wl, !ranked, !online, !spectators)',
      'Hero stats commands (!dotabuff, !opendota, !builds)',
      'Game stats commands (!gpm, !xpm, !apm)',
      'Manual setup process',
    ],
    logo: (
      <Image
        src='https://cdn.betterttv.net/emote/58cd3345994bb43c8d300b82/3x.webp'
        width={24}
        height={24}
        alt=''
      />
    ),
    logomarkClassName: 'fill-gray-300',
    name: 'Free',
    price: { annual: '$0', lifetime: '$0', monthly: '$0' },
    tier: SUBSCRIPTION_TIERS.FREE,
  },
  {
    button: {
      href: `/dashboard/billing?plan=${SUBSCRIPTION_TIERS.PRO}`,
      label: 'Subscribe',
    },
    description:
      'Everything in Free, plus automatic Twitch predictions, advanced overlays and Pro commands.',
    featured: true,
    features: [
      'All Free features',
      'Automated setup (OBS, 7TV, Twitch)',
      'Automatic Twitch predictions for each match',
      'Pro commands (!hero, !np, !items, !gm, !smurfs)',
      'Advanced overlays (XL Minimap, Anti-snipe blockers)',
      'Minimap blocker intensity control',
      'Notable players overlay with flags',
      'Win probability overlay with !wp command',
      'Stream delay customization',
      'Auto OBS scene switcher',
      'Auto Roshan and Aegis overlay timers and commands',
      isFeatureEnabled('enableLastFmOverlay')
        ? 'Spotify / YouTube integration (overlay and !song command)'
        : 'Spotify / YouTube integration (!song command)',
      'Advanced game events (Midas, Rosh events, Neutral items)',
      'Manager access',
      <span key='beta-features' className='flex items-center gap-1'>
        <Star size={16} aria-hidden className='shrink-0 text-yellow-500' /> Early access to beta
        features and updates
      </span>,
    ],
    hasTrial: true,
    logo: (
      <Image
        src='https://cdn.betterttv.net/emote/5ff1bbbf9d7d952e405a2edc/3x.webp'
        width={24}
        height={24}
        className='rounded-sm'
        alt=''
      />
    ),
    logomarkClassName: 'fill-purple-500',
    name: 'Pro',
    price: {
      annual: '$57',
      lifetime: '$99',
      monthly: '$6',
    },
    tier: SUBSCRIPTION_TIERS.PRO,
  },
]
