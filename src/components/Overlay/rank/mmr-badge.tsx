import { clsx } from 'clsx'

import NumberTicker from '@/components/magicui/number-ticker'
import { useTransformRes } from '@/lib/hooks/use-transform-res'

import { Badge } from '../../badge'
import { Card } from '../../card'

interface NumbersProps {
  leaderboardPosition?: number | null
  playerRank?: number | null
  className?: string
}

const Numbers: React.FC<NumbersProps> = ({ leaderboardPosition, playerRank, className = '' }) => {
  const transformRes = useTransformRes()
  const fontSize = transformRes({ h: 18 })

  const showLeaderboard = Boolean(leaderboardPosition)

  return (
    <div
      id='rank-numbers'
      style={{ fontSize }}
      className={clsx(className, 'flex flex-col items-center')}
    >
      {showLeaderboard && <span>{`#${leaderboardPosition}`}</span>}
      {playerRank !== null && playerRank !== undefined && playerRank > 0 && (
        <span className={showLeaderboard ? 'text-base' : ''}>
          <NumberTicker value={playerRank} />
          {' MMR'}
        </span>
      )}
    </div>
  )
}

export const MMRBadge = ({
  image,
  leaderboard = null,
  rank,
  mainScreen = false,
  className = '',
  notLoaded: _notLoaded,
  style,
  ...props
}: {
  image?: string | null
  leaderboard?: number | null
  rank?: number | null
  mainScreen?: boolean
  className?: string
  notLoaded?: boolean
  style?: React.CSSProperties
}) => {
  const res = useTransformRes()
  const hasImage = Boolean(image)
  const hasLeaderboard = Boolean(leaderboard)
  const hasRank = Boolean(rank)
  if (!hasImage && !hasLeaderboard && !hasRank) {
    return null
  }

  if (mainScreen) {
    return (
      <div
        {...props}
        style={style}
        className={clsx('flex h-full items-center space-x-1 text-[#e4d98d]', className)}
      >
        <Badge
          key='main-badge'
          width={res({ w: 75 })}
          height={res({ h: 75 })}
          image={image}
          style={{
            marginTop: res({ h: 20 }),
          }}
        />
        <Numbers playerRank={rank} leaderboardPosition={leaderboard} />
      </div>
    )
  }

  return (
    <Card {...props} style={style} className={clsx(className, 'rounded-bl-none')} id='rank-card'>
      <Badge
        key='card-badge'
        width={res({ w: 82 })}
        height={res({ h: 82 })}
        image={image}
        id='rank-badge'
      />
      <Numbers
        playerRank={rank}
        leaderboardPosition={leaderboard}
        className={clsx(
          !hasImage && 'mt-0',
          (leaderboard === null
            ? ['80.png', '91.png', '92.png'].includes(image ?? '')
            : hasLeaderboard) && '-mt-1',
          hasImage && hasRank && !hasLeaderboard && '-mt-3',
        )}
      />
    </Card>
  )
}
