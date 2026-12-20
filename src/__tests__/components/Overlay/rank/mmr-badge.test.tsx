import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { MMRBadge } from '@/components/Overlay/rank/mmr-badge'

describe(MMRBadge, () => {
  it('does not substitute the uncalibrated medal when rank images are hidden', () => {
    render(<MMRBadge image={undefined} leaderboard={189} rank={undefined} />)

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('#189')).toBeInTheDocument()
  })
})
