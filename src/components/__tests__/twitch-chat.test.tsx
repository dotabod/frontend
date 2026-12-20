import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import TwitchChat from '../twitch-chat'

describe(TwitchChat, () => {
  it('keeps the supplied messages intact when a preview is updated', () => {
    const responses = ['First message']
    const { rerender } = render(<TwitchChat responses={responses} response='Initial reply' />)
    expect(screen.getByText('Initial reply')).toBeInTheDocument()

    rerender(<TwitchChat responses={responses} response={<strong>Updated reply</strong>} />)
    expect(responses).toStrictEqual(['First message'])
    expect(screen.queryByText('Initial reply')).not.toBeInTheDocument()
    expect(screen.getByText('Updated reply')).toBeInTheDocument()
    expect(screen.getAllByText('dotabod')).toHaveLength(2)
  })
})
