import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App, ConfigProvider } from 'antd'
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime'
import type { NextRouter } from 'next/router'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SubscriptionProviderMain } from '@/hooks/subscription-provider'
import { defaultSettings, Settings } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'

import { PredictionSettingsForm } from '../bets-card'
import type { PredictionSettings } from '../prediction-editor'
import { PredictionForm } from '../prediction-form'

const saved = { duration: 90, no: 'Lose', title: 'Win this game?', yes: 'Win' }
const settings = {
  settings: [{ key: 'betsInfo', value: saved }],
  subscription: { status: 'ACTIVE', tier: 'PRO' },
}

const unexpectedNavigation = (): never => {
  throw new Error('Prediction edits should stay on the current page')
}

const route = '/dashboard/features'
const router: NextRouter = {
  asPath: route,
  back: unexpectedNavigation,
  basePath: '',
  beforePopState: unexpectedNavigation,
  events: { emit: unexpectedNavigation, off: unexpectedNavigation, on: unexpectedNavigation },
  forward: unexpectedNavigation,
  isFallback: false,
  isLocaleDomain: false,
  isPreview: false,
  isReady: true,
  pathname: route,
  prefetch: unexpectedNavigation,
  push: unexpectedNavigation,
  query: {},
  reload: unexpectedNavigation,
  replace: unexpectedNavigation,
  route,
}

const field = (label: string) => screen.getByLabelText(label)
const edit = (label: string, value: string) => {
  fireEvent.change(field(label), { target: { value } })
}
const button = (name: string) => screen.getByRole('button', { name })
const interact = async (action: () => void) => {
  await act(async () => {
    action()
    // Ant Design finishes form validation in a microtask.
    await Promise.resolve()
  })
}
const click = async (name: string) => {
  await interact(() => {
    fireEvent.click(button(name))
  })
}
const submit = async () => {
  await interact(() => {
    fireEvent.submit(screen.getByRole('form', { name: 'Prediction settings' }))
  })
}

const renderEditor = () => {
  const save = vi.fn<(value: PredictionSettings) => Promise<boolean>>()
  const form = (value: PredictionSettings) => (
    <PredictionForm settings={value} save={save} disabled={false} />
  )
  const { rerender } = render(form(saved))
  return {
    refresh: (value: PredictionSettings) => {
      rerender(form(value))
    },
    save,
  }
}

const OtherSetting = () => {
  const { data, updateSetting } = useUpdateSetting(Settings.bets)
  return (
    <button
      type='button'
      onClick={() => {
        updateSetting(false)
      }}
    >
      {data ? 'Other setting on' : 'Other setting off'}
    </button>
  )
}

const renderConnectedForm = (request: typeof fetch, withOtherSetting = false) => {
  const fetchSettings = async (url: RequestInfo | URL, init?: RequestInit) => {
    if (url === '/api/settings') {
      return Response.json(settings)
    }
    return await request(url, init)
  }
  vi.stubGlobal('fetch', fetchSettings)
  render(
    <RouterContext.Provider value={router}>
      <SWRConfig value={{ provider: () => new Map() }}>
        <ConfigProvider theme={{ token: { motion: false } }}>
          <App>
            <SubscriptionProviderMain>
              <PredictionSettingsForm />
              {withOtherSetting && <OtherSetting />}
            </SubscriptionProviderMain>
          </App>
        </ConfigProvider>
      </SWRConfig>
    </RouterContext.Provider>,
  )
}

const queueSecondSave = async (second: Promise<Response>) => {
  const first = Promise.withResolvers<Response>()
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(settings.settings[0]))
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second)
  renderConnectedForm(request)
  await screen.findByDisplayValue(saved.title)
  edit('Title', 'First')
  await click('Save')
  edit('Title', 'Second')
  await click('Queue save')
  edit('Title', 'Third')
  return { first, request }
}

const patch = (title: string, duration = '90'): [string, unknown] => [
  '/api/settings/betsInfo',
  expect.objectContaining({
    body: JSON.stringify({ value: { duration, no: saved.no, title, yes: saved.yes } }),
    method: 'PATCH',
  }),
]

describe('Prediction settings', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps focus on equivalent refreshes and becomes clean on revert', () => {
    const { refresh } = renderEditor()
    act(() => {
      field('Title').focus()
    })
    edit('Title', 'Another title')
    refresh({ ...saved, duration: '90' })
    expect(field('Title')).toHaveFocus()
    expect(field('Title')).toHaveValue('Another title')
    edit('Title', saved.title)
    expect(button('Save')).toBeDisabled()
  })

  it('does not report pending changes when the submitted values are equivalent', () => {
    renderEditor()
    edit('Yes', ' Win ')
    expect(button('Save')).toBeDisabled()
    expect(screen.queryByText(/Unsaved changes/u)).toBeNull()
  })

  it('stages defaults without saving and discards all fields together', async () => {
    const { save } = renderEditor()
    await click('Restore defaults')
    expect(field('Title')).toHaveValue(defaultSettings.betsInfo.title)
    expect(field('Duration')).toHaveValue(defaultSettings.betsInfo.duration)
    await click('Discard')
    expect(field('Title')).toHaveValue(saved.title)
    expect(field('Duration')).toHaveValue(saved.duration)
    expect(save).not.toHaveBeenCalled()
  })

  it('blocks ambiguous answers and invalid durations even on form submission', async () => {
    const { save } = renderEditor()
    edit('No', ' wIn ')
    edit('Duration', '90.5')
    edit('Title', '   ')
    expect(field('No')).toHaveAccessibleDescription('Use different answers for Yes and No.')
    expect(field('Duration')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Title')).toHaveAttribute('aria-invalid', 'true')
    await submit()
    expect(save).not.toHaveBeenCalled()
    edit('Yes', 'Victory')
    edit('Duration', '30')
    edit('Title', saved.title)
    expect(button('Save')).toBeEnabled()
  })

  it('requires a choice on conflicts and discards to the newest saved value', async () => {
    const { refresh, save } = renderEditor()
    edit('Yes', 'Victory')
    refresh({ ...saved, yes: 'Won' })
    expect(field('Yes')).toHaveValue('Victory')
    expect(button('Save')).toBeDisabled()
    await click('Keep my edits')
    expect(button('Save')).toBeEnabled()
    await click('Discard')
    expect(field('Yes')).toHaveValue('Won')
    expect(save).not.toHaveBeenCalled()
  })

  it('uses defaults for a missing record and writes only on explicit save', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(null))
      .mockResolvedValueOnce(Response.json({ status: 'ok' }))
    renderConnectedForm(request)
    await waitFor(() => {
      expect(field('Title')).toBeEnabled()
    })
    expect(request).toHaveBeenCalledWith('/api/settings/betsInfo', undefined)
    expect(field('Title')).toHaveValue(defaultSettings.betsInfo.title)
    expect(button('Save')).toBeDisabled()
    edit('Title', 'New')
    await click('Save')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('retries a failed load before allowing changes', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json(settings.settings[0]))
    renderConnectedForm(request)
    await screen.findByText(/Couldn’t load prediction settings/u)
    expect(screen.queryByLabelText('Title')).toBeNull()
    await click('Retry loading')
    const title = await screen.findByDisplayValue(saved.title)
    expect(title).toBeEnabled()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('retains the draft across SWR rollback and retries the exact payload once', async () => {
    const attempt = Promise.withResolvers<Response>()
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(settings.settings[0]))
      .mockReturnValueOnce(attempt.promise)
      .mockResolvedValueOnce(Response.json({ status: 'ok' }))
    renderConnectedForm(request)
    await screen.findByDisplayValue(saved.title)
    const title = 'Win with [heroname]?'
    edit('Title', ` ${title} `)
    edit('Duration', '1800')
    await click('Save')
    expect(button('Queue save')).toBeDisabled()
    await submit()
    await act(async () => {
      attempt.resolve(new Response(null, { status: 422 }))
      await attempt.promise
    })
    await screen.findByText(/Your edits are still here/u)
    expect(field('Title')).toHaveValue(title)
    await click('Retry save')
    expect(button('Save')).toBeDisabled()
    expect(request.mock.calls.slice(1)).toStrictEqual([patch(title, '1800'), patch(title, '1800')])
    edit('Duration', '180')
    await click('Discard')
    expect(field('Duration')).toHaveValue(1800)
  })

  it.each([true, false])(
    'isolates overlapping setting rollbacks when prediction success is %s',
    async (success) => {
      const prediction = Promise.withResolvers<Response>()
      const other = Promise.withResolvers<Response>()
      const request = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
        if (init?.method === 'PATCH') {
          return await (url === '/api/settings/betsInfo' ? prediction.promise : other.promise)
        }
        return Response.json(settings.settings[0])
      })
      renderConnectedForm(request, true)
      await screen.findByDisplayValue(saved.title)
      edit('Title', 'Latest')
      await click('Save')
      await click('Other setting on')
      await act(async () => {
        prediction.resolve(new Response(null, { status: success ? 200 : 500 }))
        await prediction.promise
      })
      await act(async () => {
        other.resolve(new Response(null, { status: success ? 500 : 200 }))
        await other.promise
      })
      expect(field('Title')).toHaveValue('Latest')
      expect(button(success ? 'Other setting on' : 'Other setting off')).toBeEnabled()
      edit('Title', 'Another')
      await click('Discard')
      expect(field('Title')).toHaveValue(success ? 'Latest' : saved.title)
    },
  )

  it('runs the queued save after rollback without treating later typing as submitted', async () => {
    const { first, request } = await queueSecondSave(
      Promise.resolve(Response.json({ status: 'ok' })),
    )
    await act(async () => {
      first.resolve(new Response(null, { status: 500 }))
      await first.promise
    })
    expect(request.mock.calls.slice(1)).toStrictEqual([patch('First'), patch('Second')])
    expect(field('Title')).toHaveValue('Third')
    expect(button('Save')).toBeEnabled()
    await click('Discard')
    expect(field('Title')).toHaveValue('Second')
  })

  it('serializes overlapping submissions and keeps later typing through success and failure', async () => {
    const second = Promise.withResolvers<Response>()
    const { first, request } = await queueSecondSave(second.promise)
    expect({
      feedback: screen.getByRole('status').textContent,
      requests: request.mock.calls.slice(1),
    }).toStrictEqual({
      feedback: 'Saving… Next save queued. Unsaved changes',
      requests: [patch('First')],
    })
    await act(async () => {
      first.resolve(Response.json({ status: 'ok' }))
      await first.promise
    })
    expect(request.mock.calls.slice(1)).toStrictEqual([patch('First'), patch('Second')])
    expect(field('Title')).toHaveValue('Third')
    await act(async () => {
      second.reject(new TypeError('Offline'))
      await Promise.allSettled([second.promise])
    })
    await screen.findByText(/Your edits are still here/u)
    expect(field('Title')).toHaveValue('Third')
    await click('Discard')
    expect(field('Title')).toHaveValue('First')
  })
})
