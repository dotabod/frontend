import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import MmrForm from '@/components/Dashboard/Features/mmr-form'

import { renderDashboard } from './render-dashboard'

describe(MmrForm, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('edits owned accounts without connectedUserIds and keeps linked accounts read-only', async () => {
    const owned = {
      canEdit: true,
      leaderboard_rank: null,
      mmr: 5000,
      name: 'Owned account',
      steam32Id: 111,
    }
    const linked = {
      ...owned,
      canEdit: false,
      connectedUserIds: ['owner-name'],
      mmr: 4000,
      name: 'Linked account',
      steam32Id: 222,
    }
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}))
    vi.stubGlobal('fetch', request)
    renderDashboard(<MmrForm />, {
      fallback: {
        '/api/settings/accounts': { accounts: [owned, linked] },
        '/api/steam/111/222': { data: [] },
      },
    })
    expect(screen.getByText('owner-name')).toHaveAttribute('href', 'https://twitch.tv/owner-name')
    expect(screen.getByDisplayValue('4000')).toBeDisabled()
    fireEvent.change(screen.getByDisplayValue('5000'), { target: { value: '6000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save account' }))
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith(
        '/api/settings/accounts',
        expect.objectContaining({
          body: JSON.stringify([{ ...owned, mmr: 6000 }]),
          method: 'PATCH',
        }),
      )
    })
  })
})
