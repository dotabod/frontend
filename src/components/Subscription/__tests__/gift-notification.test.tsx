import { cleanup, renderHook, screen } from '@testing-library/react'
import { App } from 'antd'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useGiftNotification } from '../gift-notification'

const renderPopup = async (giftMessage: string | null) => {
  renderHook(
    () => {
      useGiftNotification(
        { giftMessage, giftType: 'monthly', id: 'gift-1', senderName: 'JohnDoe' },
        vi.fn<() => void>(),
      )
    },
    { wrapper: App },
  )
  await screen.findByText(/JohnDoe has gifted you/u)
}

describe(useGiftNotification, () => {
  afterEach(() => {
    cleanup()
  })

  it('quotes the message sent with the gift', async () => {
    await renderPopup('Enjoy!')
    expect(screen.getByText('"Enjoy!"')).toBeTruthy()
  })

  it.each([null, ''])('shows no quotes when the gift message is %j', async (giftMessage) => {
    await renderPopup(giftMessage)
    expect(screen.queryByText(/"/u)).toBeNull()
  })
})
