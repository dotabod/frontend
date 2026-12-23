import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ChatBot from '@/components/Dashboard/chat-bot'
import { DisableToggle } from '@/components/Dashboard/disable-toggle'
import { PredictionSettingsForm } from '@/components/Dashboard/Features/bets-card'
import MmrForm from '@/components/Dashboard/Features/mmr-form'
import StreamDelayCard from '@/components/Dashboard/Features/stream-delay'
import { ObsSetup } from '@/components/Dashboard/obs-setup'
import LastFmOverlay from '@/components/Overlay/last-fm-overlay'
import { Settings } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'

import { renderDashboard, stubSettingsApi } from './settings-api'

const account = {
  canEdit: true,
  connectedUserIds: [],
  leaderboard_rank: null,
  mmr: 0,
  name: 'Main',
  steam32Id: 111,
}
const disabled = { settings: [{ key: 'commandDisable', value: true }] }

const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } })
}
const respond = async (patch: { respond: (status?: number) => void }, status?: number) => {
  await act(async () => {
    patch.respond(status)
    await Promise.resolve()
  })
}
const notice = async () => {
  const title = await screen.findByText('Dotabod is currently disabled.')
  const panel = title.closest<HTMLElement>('.ant-notification-notice')
  if (panel === null) {
    throw new Error('The notice is not open')
  }
  return panel
}
const enableFromNotice = async () => {
  fireEvent.click(within(await notice()).getByRole('switch'))
}

const Counter = () => {
  const { confirmed, data, updateSetting } = useUpdateSetting<number>(Settings.streamDelay)
  const bets = useUpdateSetting(Settings.bets)
  return (
    <>
      <output>{`shown ${data}, saved ${confirmed}, bets ${bets.data}`}</output>
      {[1, 2, 3].map((value) => (
        <button
          key={value}
          type='button'
          onClick={() => {
            updateSetting(value)
          }}
        >
          {value}
        </button>
      ))}
      <button
        type='button'
        onClick={() => {
          bets.updateSetting(false)
        }}
      >
        bets off
      </button>
    </>
  )
}
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const openCounter = async () => {
  const api = stubSettingsApi({
    settings: [
      { key: 'streamDelay', value: 0 },
      { key: 'bets', value: true },
    ],
  })
  renderDashboard(<Counter />)
  await screen.findByText('shown 0, saved 0, bets true')
  return api
}
const values = (patches: { body: string }[]) => patches.map(({ body }) => body)

describe('settings saves', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the MMR form on the setup page until the save is confirmed', async () => {
    const { lost, patches } = stubSettingsApi()
    renderDashboard(<ChatBot />)
    type(await screen.findByLabelText('Enter your current MMR'), '4200')
    await waitFor(() => {
      expect(patches).toHaveLength(1)
    })

    expect(screen.queryByText('MMR saved')).toBeNull()
    await respond(patches[0])
    await expect(screen.findByText('MMR saved')).resolves.toBeVisible()
    expect(lost).toStrictEqual([])
  })

  it('does not claim a failed account MMR was saved on the setup page', async () => {
    const { lost, patches } = stubSettingsApi({ accounts: [account] })
    renderDashboard(<ChatBot />)
    type(await screen.findByRole('spinbutton'), '4200')
    fireEvent.click(await screen.findByRole('button', { name: /save account/iu }))
    await waitFor(() => {
      expect(patches).toHaveLength(1)
    })
    await respond(patches[0], 500)

    await screen.findByText("Couldn't save. Try again in a moment.")
    expect(screen.queryByText('MMR saved')).toBeNull()
    expect(lost).toStrictEqual([])
  })

  it('keeps the disabled notice until turning Dotabod on is confirmed', async () => {
    const { lost, patches } = stubSettingsApi(disabled)
    renderDashboard(<DisableToggle />)
    await enableFromNotice()

    expect(patches).toMatchObject([
      { body: '{"value":false}', url: '/api/settings/commandDisable' },
    ])
    await expect(notice()).resolves.toBeVisible()
    await respond(patches[0])
    await waitFor(() => {
      expect(screen.queryByText('Dotabod is currently disabled.')).toBeNull()
    })
    expect(lost).toStrictEqual([])
  })

  it('leaves Dotabod shown as disabled when turning it on fails', async () => {
    const { patches } = stubSettingsApi(disabled)
    renderDashboard(<DisableToggle />)
    await enableFromNotice()
    await respond(patches[0], 500)

    await screen.findByText("Couldn't save. Try again in a moment.")
    for (const toggle of screen.getAllByRole('switch')) {
      expect(toggle).not.toBeChecked()
    }
  })

  it('finishes a save and reports it after the page is left', async () => {
    const { lost, patches } = stubSettingsApi({ accounts: [account] })
    const { leave } = renderDashboard(<MmrForm />)
    type(await screen.findByRole('spinbutton'), '5100')
    fireEvent.click(await screen.findByRole('button', { name: /save account/iu }))
    await waitFor(() => {
      expect(patches).toHaveLength(1)
    })
    leave()
    await respond(patches[0], 500)

    await screen.findByText("Couldn't save. Try again in a moment.")
    expect(lost).toStrictEqual([])
  })

  it('sends a delayed stream delay when the page is left before the delay ends', async () => {
    const { lost, patches } = stubSettingsApi()
    const { leave } = renderDashboard(<StreamDelayCard />)
    const [, seconds] = await screen.findAllByRole('spinbutton')
    type(seconds, '12')
    leave()

    await waitFor(() => {
      expect(patches).toMatchObject([{ body: '{"value":12000}', url: '/api/settings/streamDelay' }])
    })
    expect(lost).toStrictEqual([])
  })

  it('sends a delayed MMR when the page is left before the delay ends', async () => {
    const { patches } = stubSettingsApi()
    const { leave } = renderDashboard(<MmrForm />)
    type(await screen.findByLabelText('Enter your current MMR'), '4200')
    leave()

    await waitFor(() => {
      expect(patches).toMatchObject([{ body: '{"value":4200}', url: '/api/settings/mmr' }])
    })
  })

  it('sends delayed OBS details after the form is gone', async () => {
    const { patches } = stubSettingsApi()
    const { leave } = renderDashboard(<ObsSetup />)
    type(await screen.findByLabelText('OBS WebSocket Password'), 'fixture-password')
    leave()

    await waitFor(() => {
      expect(patches).toMatchObject([
        { body: '{"value":"fixture-password"}', url: '/api/settings/obsServerPassword' },
      ])
    })
  })

  it('saves a Last.fm username when the page is left without leaving the field', async () => {
    const { patches } = stubSettingsApi()
    const { leave } = renderDashboard(<LastFmOverlay />)
    type(await screen.findByLabelText('Last.fm Username'), 'listener')
    leave()

    await waitFor(() => {
      expect(patches).toMatchObject([
        { body: '{"value":"listener"}', url: '/api/settings/lastFmUsername' },
      ])
    })
  })

  it('sends a queued prediction save when the page is left', async () => {
    const { patches } = stubSettingsApi()
    const { leave } = renderDashboard(<PredictionSettingsForm />)
    const title = await screen.findByLabelText('Title')
    await waitFor(() => {
      expect(title).toBeEnabled()
    })
    type(title, 'First')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(patches).toHaveLength(1)
    })
    type(title, 'Second')
    fireEvent.click(await screen.findByRole('button', { name: 'Queue save' }))
    await screen.findByText(/Next save queued/u)
    leave()
    await respond(patches[0])

    await waitFor(() => {
      expect(patches).toHaveLength(2)
    })
    expect(patches[1].body).toContain('Second')
  })

  it('sends quick changes to one setting in order, so the last one wins', async () => {
    const { patches } = await openCounter()
    press('1')
    press('2')
    expect(screen.getByRole('status')).toHaveTextContent('shown 2, saved 0')
    expect(values(patches)).toStrictEqual(['{"value":1}'])
    await respond(patches[0])
    await waitFor(() => {
      expect(values(patches)).toStrictEqual(['{"value":1}', '{"value":2}'])
    })
    expect(screen.getByRole('status')).toHaveTextContent('shown 2, saved 1')
    await respond(patches[1])
    await expect(screen.findByText('shown 2, saved 2, bets true')).resolves.toBeVisible()
  })

  it('falls back to the last confirmed value when a newer save fails', async () => {
    const { patches } = await openCounter()
    press('1')
    press('2')
    await respond(patches[0])
    await waitFor(() => {
      expect(patches).toHaveLength(2)
    })
    await respond(patches[1], 500)
    await expect(screen.findByText('shown 1, saved 1, bets true')).resolves.toBeVisible()
  })

  it('keeps a newer change when an older one fails', async () => {
    const { patches } = await openCounter()
    press('1')
    press('2')
    await respond(patches[0], 500)
    expect(screen.getByRole('status')).toHaveTextContent('shown 2, saved 0')
    await waitFor(() => {
      expect(patches).toHaveLength(2)
    })
    await respond(patches[1])
    await expect(screen.findByText('shown 2, saved 2, bets true')).resolves.toBeVisible()
  })

  it('undoes only the failed setting when another one saves at the same time', async () => {
    const { patches } = await openCounter()
    press('3')
    press('bets off')
    expect(patches).toHaveLength(2)
    await respond(patches[1])
    await respond(patches[0], 500)
    await expect(screen.findByText('shown 0, saved 0, bets false')).resolves.toBeVisible()
  })

  it('sends a waiting change at once when the page closes', async () => {
    const { patches } = await openCounter()
    press('1')
    press('2')
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    await waitFor(() => {
      expect(values(patches)).toStrictEqual(['{"value":1}', '{"value":2}'])
    })
    window.dispatchEvent(new Event('pageshow'))
    await respond(patches[1])
    await respond(patches[0])
    await expect(screen.findByText('shown 2, saved 2, bets true')).resolves.toBeVisible()
  })
})
