import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { NextRouter } from 'next/router'
import { describe, expect, it, vi } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/mock-factories'
import { SettingsSearch } from '@/components/Dashboard/settings-search'

import { renderDashboard } from './render-dashboard'

describe(SettingsSearch, () => {
  it('opens with the keyboard shortcut, navigates once and clears the search', async () => {
    const push = vi.fn<NextRouter['push']>().mockResolvedValue(true)
    renderDashboard(<SettingsSearch />, { router: createMockRouter({ push }) })
    const input = screen.getByLabelText('Search settings')
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    expect(input).toHaveFocus()
    fireEvent.change(input, { target: { value: 'help center' } })
    const result = await screen.findByText('Help center')
    await waitFor(() => {
      expect(result).toBeVisible()
    })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(push).toHaveBeenCalledExactlyOnceWith('/dashboard/help')
    expect(input).toHaveValue('')
  })
})
