import { useState } from 'react'

import type { RankImageDetails } from '@/lib/hooks/use-socket'
import type { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { getRankDetail } from '@/lib/ranks'

type SettingsData = ReturnType<typeof useUpdateSetting>['original']
const waiting: RankImageDetails = { image: '0.png', leaderboard: 0, notLoaded: true, rank: 0 }

const fromSettings = (original: SettingsData) => {
  const account = original.SteamAccount?.[0]
  const leaderboard = account?.leaderboard_rank ?? null
  const detail = getRankDetail(account?.mmr ?? original.mmr ?? 0, leaderboard)
  if (detail === null) {
    return null
  }
  return {
    image: detail.myRank?.image ?? '0.png',
    leaderboard: 'standing' in detail ? detail.standing : leaderboard,
    notLoaded: false,
    rank: detail.mmr,
  }
}

// A socket medal supersedes the saved rank until the next settings snapshot.
// A refresh with no calibrated rank should not erase a live medal.
export const useOverlayRank = (original: SettingsData, fallback: RankImageDetails = waiting) => {
  const [live, setLive] = useState<{ details: RankImageDetails; source: SettingsData } | null>(null)
  const setRankImageDetails = (details: RankImageDetails) => {
    setLive({ details, source: original })
  }
  const rankImageDetails =
    live?.source === original ? live.details : (fromSettings(original) ?? live?.details ?? fallback)
  return { rankImageDetails, setRankImageDetails }
}
