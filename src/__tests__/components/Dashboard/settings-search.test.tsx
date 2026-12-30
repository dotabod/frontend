import { setTimeout } from 'node:timers/promises'

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { Suspense, use, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { createMockRouter } from '@/__tests__/utils/navigation'
import { SettingsSearch } from '@/components/Dashboard/settings-search'

import { renderDashboard } from './render-dashboard'

const SettingPage = ({ section }: { section: Promise<string> }) => (
  <div id={use(section)} data-testid='setting' />
)

describe(SettingsSearch, () => {
  it('opens with the keyboard shortcut, navigates once and clears the search', async () => {
    const push = vi.fn<AppRouterInstance['push']>()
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

  it('highlights the setting only after its page has loaded', async () => {
    const loading = Promise.withResolvers<string>()
    const push = vi.fn<AppRouterInstance['push']>()
    const Dashboard = () => {
      const [section, setSection] = useState<Promise<string> | null>(null)
      push.mockImplementation(() => {
        setSection(loading.promise)
      })
      return (
        <Suspense>
          <SettingsSearch />
          {section && <SettingPage section={section} />}
        </Suspense>
      )
    }
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockReturnValue()
    renderDashboard(<Dashboard />, { router: createMockRouter({ push }) })
    const input = screen.getByLabelText('Search settings')
    fireEvent.change(input, { target: { value: 'aegis timer' } })
    await screen.findByText('Aegis timer')
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
      await setTimeout(50)
    })
    expect(push).toHaveBeenCalledExactlyOnceWith('/dashboard/features/overlay')
    expect(scrollIntoView).not.toHaveBeenCalled()

    await act(async () => {
      loading.resolve('rosh')
      await loading.promise
    })
    await waitFor(() => {
      expect(screen.getByTestId('setting')).toHaveClass('ring-2')
    })
    expect(scrollIntoView).toHaveBeenCalledOnce()
    scrollIntoView.mockRestore()
  })
})
