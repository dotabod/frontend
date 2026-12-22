import type { PollData } from '@/components/Overlay/poll-overlay'

const DEV_MODE_STORAGE_KEY = 'isDev'

export const isDev = () => {
  if (typeof window === 'undefined') {
    return false
  }

  try {
    return window.localStorage.getItem(DEV_MODE_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

type BlockScreen =
  | 'arcade'
  | 'empty'
  | 'picks'
  | 'playing'
  | 'strategy'
  | 'strategy-2'
  | 'spectator'

interface BlockType {
  matchId: number | null
  team: 'radiant' | 'dire' | null
  type: BlockScreen | null
}
export type { BlockType as blockType }
export const devBlockTypes: BlockType = {
  matchId: 123_456_789,
  team: 'radiant',
  type: 'playing',
}
export const devPoll: PollData = {
  choices: [
    {
      title: 'Always',
      totalVotes: 530_104,
    },
    {
      title: 'Never',
      totalVotes: 323_909,
    },
  ],
  // oxlint-disable-next-line react-doctor/no-impure-call-at-module-scope -- Development fixture; the poll only needs to end after the page loads.
  endDate: Date.now() + 300_000,
  title: 'Will we win with Muerta?',
}
export const devRank = {
  image: '55.png',
  leaderboard: 0,
  rank: 5500,
}
export const devWL = {
  records: [
    {
      lose: 1,
      type: 'U',
      win: 5,
    },
  ],
  statsDays: 30,
}

export const devRadiantWinChance = {
  time: 256,
  value: 45,
  visible: true,
}
