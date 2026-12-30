import { fireEvent, render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it } from 'vitest'

import { Navigation } from '@/__tests__/utils/navigation'
import CommandDetail from '@/components/Dashboard/command-detail'
import { matchesCommand } from '@/components/Dashboard/matches-command'
import { SubscriptionContext } from '@/hooks/use-subscription'

const subscription = { isLoading: false, isSubscribed: false, subscription: null }
const commands = Object.values(CommandDetail)
const search = (value: string) => {
  fireEvent.change(screen.getByLabelText('Search'), { target: { value } })
}

describe('Dashboard command search', () => {
  beforeEach(async () => {
    const { default: CommandsPage } =
      await import('@/app/(dashboard)/dashboard/commands/commands-page')
    render(
      <Navigation pathname='/dashboard/commands'>
        {/* Keep settings requests disabled. */}
        <SWRConfig value={{ isPaused: () => true }}>
          <SubscriptionContext.Provider value={subscription}>
            <CommandsPage />
          </SubscriptionContext.Provider>
        </SWRConfig>
      </Navigation>,
    )
    // The first import loads the whole page, which can pass the default 10 seconds on a busy machine.
  }, 30_000)

  it('reports filtered and empty results and resets the complete list', () => {
    const count = screen.getByRole('status')
    const matching = commands.filter((command) => matchesCommand(command, 'mmr')).length
    search('mmr')
    expect(count).toHaveTextContent(`${matching} of ${commands.length} commands`)
    expect(screen.getByLabelText('MMR')).toBeVisible()
    search('nonexistent-command')
    expect(screen.getByText('No matching commands')).toBeVisible()
    fireEvent.click(screen.getByText('Reset filters'))
    expect(screen.getByLabelText('Search')).toHaveValue('')
    expect(count).toHaveTextContent(`${commands.length} of ${commands.length} commands`)
  })

  it('preserves the expanded row and mounted switch while they are filtered out', () => {
    const row = screen.getByText('!apm').closest('button')
    const toggle = screen.getByLabelText('APM')
    if (!row) {
      throw new Error('Missing APM disclosure')
    }
    fireEvent.click(row)
    search('mmr')
    expect(toggle).toBeInTheDocument()
    expect(toggle).not.toBeVisible()
    search('')
    expect(toggle).toBeVisible()
    expect(row).toHaveAttribute('aria-expanded', 'true')
    expect(row).toBeVisible()
  })
})
