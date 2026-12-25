import { fireEvent, render, screen } from '@testing-library/react'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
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
    // The server guard checks these at import. Keep settings requests disabled until router readiness.
    vi.stubEnv('TWITCH_CLIENT_ID', 'test-client')
    vi.stubEnv('TWITCH_CLIENT_SECRET', 'test-secret')
    vi.stubEnv('NEXTAUTH_SECRET', 'test-auth')
    const { default: CommandsPage } = await import('@/pages/dashboard/commands')
    const router = createMockRouter({ isReady: false, pathname: '/dashboard/commands' })
    render(
      <RouterContext.Provider value={router}>
        <SubscriptionContext.Provider value={subscription}>
          <CommandsPage />
        </SubscriptionContext.Provider>
      </RouterContext.Provider>,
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
