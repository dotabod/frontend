import { Skeleton } from 'antd'

import { useWinLoss } from '@/lib/hooks/use-win-loss'

const getWindowLabel = function getWindowLabel(
  statsDays: number | null,
  statsDaysTotal?: number | null,
): string {
  if (statsDays === null) {
    return 'This stream'
  }
  if (statsDaysTotal !== null && statsDaysTotal !== undefined && statsDaysTotal !== 0) {
    return `${statsDays} of ${statsDaysTotal} days`
  }
  return `Last ${statsDays} ${statsDays === 1 ? 'day' : 'days'}`
}

export const ProfileWinLossCounter = ({ twitchId }: { twitchId?: string | null }) => {
  const { error, loading, wl } = useWinLoss({ twitchId })

  const hasError = error !== null && error !== ''
  if (twitchId === undefined || twitchId === null || twitchId === '' || hasError) {
    return null
  }
  if (loading || !wl) {
    return <Skeleton.Input active size='small' style={{ height: 20, width: 150 }} />
  }

  return (
    <span
      aria-label='Win/loss record'
      aria-live='polite'
      className='inline-flex flex-wrap items-center gap-2 tabular-nums'
    >
      <span className='text-xs font-medium text-gray-400'>WL</span>
      {wl.records.map(({ lose, type, win }) => (
        <span key={type} className='whitespace-nowrap text-gray-200'>
          <span className='text-emerald-300'>{win || 0} W</span>{' '}
          <span className='text-gray-500'>-</span>{' '}
          <span className='text-red-300'>{lose || 0} L</span>
          {wl.records.length > 1 && <span className='ms-1 text-xs text-gray-400'>{type}</span>}
        </span>
      ))}
      <span className='rounded-md border border-white/10 bg-[#151927] px-2 py-0.5 text-xs text-gray-300'>
        {getWindowLabel(wl.statsDays, wl.statsDaysTotal)}
      </span>
    </span>
  )
}
