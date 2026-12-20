import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDashboard } from '@/__tests__/components/Dashboard/render-dashboard'
import WinLossOverlay from '@/components/Overlay/win-loss-overlay'
import type { WLRecord } from '@/lib/hooks/use-socket'
import type { WinLossTransport } from '@/lib/hooks/use-win-loss'

interface PreviewOptions {
  autoRespond?: boolean
  records?: WLRecord[]
  statsDays?: number | null
  statsStartDate?: string | null
}

const renderPreview = ({
  autoRespond = true,
  records,
  statsDays = 30,
  statsStartDate = '2026-08-21',
}: PreviewOptions = {}) => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ok: true }))
  vi.stubGlobal('fetch', request)
  const emit = vi.fn<WinLossTransport['emit']>((_event, options, acknowledge) => {
    if (!autoRespond) {
      return
    }
    const days = options.statsDays ?? null
    const challenge = options.statsStartDate !== undefined && options.statsStartDate !== null
    acknowledge({
      records: records ?? [{ lose: 4, type: 'R', win: challenge ? 14 : 12 }],
      statsDays: challenge ? 14 : days,
      statsDaysTotal: challenge ? days : null,
    })
  })
  const socket: WinLossTransport = {
    connected: true,
    disconnect: vi.fn<WinLossTransport['disconnect']>(),
    emit,
    off: vi.fn<WinLossTransport['off']>(),
    on: vi.fn<WinLossTransport['on']>(),
  }
  const openSocket = vi.fn<() => WinLossTransport>(() => socket)
  renderDashboard(<WinLossOverlay openSocket={openSocket} />, {
    fallback: {
      '/api/settings': {
        settings: [
          { key: 'wlStatsDays', value: statsDays },
          { key: 'wlStatsStartDate', value: statsStartDate },
        ],
      },
    },
  })
  return { emit, openSocket, request }
}

const expectSetting = (request: typeof fetch, key: string, value: string | number | null) => {
  expect(request).toHaveBeenCalledWith(
    `/api/settings/${key}`,
    expect.objectContaining({ body: JSON.stringify({ value }), method: 'PATCH' }),
  )
}

describe(WinLossOverlay, () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("previews the user's current WL instead of a sample record", () => {
    const { openSocket } = renderPreview()
    expect(screen.getByLabelText('14 of 30 challenge days elapsed')).toBeInTheDocument()
    expect(screen.getByText('14')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(openSocket).toHaveBeenCalledWith(
      process.env.NEXT_PUBLIC_GSI_WEBSOCKET_URL,
      expect.objectContaining({ auth: { client: 'win-loss', token: 'user-123' } }),
    )
  })

  it.each(['', 'not-a-date', '2026-02-30', '2026-11-23T00:00:00.000Z'])(
    'renders invalid saved challenge date %s without crashing or sending it to the socket',
    (startDate) => {
      const { emit } = renderPreview({ statsStartDate: startDate })
      expect(screen.getByRole('button', { hidden: true, name: 'Save challenge' })).toBeDisabled()
      expect(emit).toHaveBeenCalledWith(
        'request-wl',
        { statsDays: null, statsStartDate: null },
        expect.any(Function),
      )
    },
  )

  it('saves a fixed challenge start date and duration together', async () => {
    const { request } = renderPreview()
    fireEvent.change(screen.getByLabelText('Challenge start date'), {
      target: { value: '2026-08-20' },
    })
    fireEvent.change(screen.getByRole('spinbutton', { hidden: true, name: 'Challenge duration' }), {
      target: { value: '45' },
    })
    fireEvent.click(screen.getByRole('button', { hidden: true, name: 'Save challenge' }))
    await waitFor(() => {
      expectSetting(request, 'wlStatsStartDate', '2026-08-20')
      expectSetting(request, 'wlStatsDays', 45)
      expect(screen.getByLabelText('Challenge start date')).toHaveValue('2026-08-20')
    })
    expect(screen.getByText(/ends automatically.*returns to per-stream/iu)).toBeInTheDocument()
  })

  it('requests the preview with the fixed challenge boundaries', () => {
    const { emit } = renderPreview({ autoRespond: false })
    expect(emit).toHaveBeenCalledExactlyOnceWith(
      'request-wl',
      { statsDays: 30, statsStartDate: '2026-08-21' },
      expect.any(Function),
    )
    act(() => {
      emit.mock.calls[0][2]({
        records: [{ lose: 4, type: 'R', win: 30 }],
        statsDays: 14,
        statsDaysTotal: 30,
      })
    })
    expect(screen.getByLabelText('14 of 30 challenge days elapsed')).toBeInTheDocument()
    expect(screen.getByText('30')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
  })

  it('ignores out-of-order previews while reusing one connection', () => {
    const { emit, openSocket } = renderPreview({ autoRespond: false })
    fireEvent.change(screen.getByRole('spinbutton', { hidden: true, name: 'Challenge duration' }), {
      target: { value: '45' },
    })
    expect(openSocket).toHaveBeenCalledOnce()
    expect(emit).toHaveBeenCalledTimes(2)
    act(() => {
      emit.mock.calls[1][2]({
        records: [{ lose: 3, type: 'R', win: 22 }],
        statsDays: 14,
        statsDaysTotal: 45,
      })
      emit.mock.calls[0][2]({ error: 'Late response for the previous window' })
    })
    expect(screen.getByLabelText('14 of 45 challenge days elapsed')).toBeInTheDocument()
    expect(screen.getByText('22')).toBeInTheDocument()
  })

  it('keeps users per stream when no challenge is configured', () => {
    renderPreview({ statsDays: null, statsStartDate: null })
    expect(
      screen.getByText(/No challenge active.*resets when a new stream starts/iu),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('This stream')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
  })

  it('ends a challenge and returns the counter to per-stream mode', async () => {
    const { request } = renderPreview()
    fireEvent.click(screen.getByRole('button', { hidden: true, name: 'End challenge' }))
    await waitFor(() => {
      expectSetting(request, 'wlStatsStartDate', null)
      expectSetting(request, 'wlStatsDays', null)
      expect(screen.getByLabelText('Challenge start date')).toHaveValue('')
    })
  })

  it('adds a ranked win correction and immediately reloads the shared WL total', async () => {
    const { emit, request } = renderPreview()
    const initialRequests = emit.mock.calls.length
    fireEvent.click(screen.getByRole('button', { hidden: true, name: 'Add ranked win' }))
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith('/api/win-loss-adjustments', {
        body: JSON.stringify({ delta: 1, lobbyType: 7, won: true }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      expect(emit).toHaveBeenCalledTimes(initialRequests + 1)
    })
  })

  it('subtracts several unranked losses without crossing zero', async () => {
    const { request } = renderPreview({ records: [{ lose: 5, type: 'U', win: 1 }] })
    fireEvent.click(screen.getByRole('radio', { hidden: true, name: 'Unranked' }))
    fireEvent.change(screen.getByRole('spinbutton', { hidden: true, name: 'Correction amount' }), {
      target: { value: '3' },
    })
    fireEvent.click(screen.getByRole('button', { hidden: true, name: 'Remove unranked loss' }))
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith('/api/win-loss-adjustments', {
        body: JSON.stringify({ delta: -3, lobbyType: 0, won: false }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
    })
  })

  it('disables a subtraction when its amount is larger than the selected total', () => {
    renderPreview({ records: [{ lose: 2, type: 'R', win: 5 }] })
    fireEvent.change(screen.getByRole('spinbutton', { hidden: true, name: 'Correction amount' }), {
      target: { value: '3' },
    })
    expect(screen.getByRole('button', { hidden: true, name: 'Remove ranked win' })).toBeEnabled()
    expect(screen.getByRole('button', { hidden: true, name: 'Remove ranked loss' })).toBeDisabled()
  })

  it('does not allow a subtraction that would take the selected total below zero', () => {
    renderPreview({ records: [{ lose: 0, type: 'R', win: 0 }] })
    expect(screen.getByRole('button', { hidden: true, name: 'Remove ranked win' })).toBeDisabled()
    expect(screen.getByRole('button', { hidden: true, name: 'Remove ranked loss' })).toBeDisabled()
    expect(screen.getByRole('button', { hidden: true, name: 'Add ranked win' })).toBeEnabled()
    expect(screen.getByRole('button', { hidden: true, name: 'Add ranked loss' })).toBeEnabled()
  })
})
