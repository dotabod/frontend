import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { addChatMessage } from '../chat-queue'
import { ChatProvider, useChatDispatch, useChatMessages } from '../chat-state'

const Messages = () => (
  <div>
    {useChatMessages()
      .map(({ message }) => message)
      .join(' ')}
  </div>
)

const BurstPublisher = () => {
  const dispatch = useChatDispatch()
  return (
    <>
      <button
        type='button'
        onClick={() => {
          for (let index = 1; index <= 50; index += 1) {
            dispatch(addChatMessage({ message: String(index), timestamp: 1 }))
          }
        }}
      >
        Burst
      </button>
      <button
        type='button'
        onClick={() => {
          dispatch(addChatMessage({ message: 'Newer', timestamp: 1 }))
        }}
      >
        Send
      </button>
    </>
  )
}

describe(ChatProvider, () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('isolates message updates and expirations from the socket owner', () => {
    vi.useFakeTimers()
    const renders = vi.fn<() => void>()
    const Publisher = () => {
      const dispatch = useChatDispatch()
      renders()
      return (
        <button
          type='button'
          onClick={() => {
            dispatch(addChatMessage({ message: 'Translated' }))
          }}
        >
          Send
        </button>
      )
    }

    render(
      <ChatProvider>
        <Publisher />
        <Messages />
      </ChatProvider>,
    )
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('Translated')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.queryByText('Translated')).not.toBeInTheDocument()
    expect(renders).toHaveBeenCalledOnce()
  })

  it('uses one timer for a burst and expires only the older message with a repeated timestamp', () => {
    vi.useFakeTimers()
    const { unmount } = render(
      <ChatProvider>
        <BurstPublisher />
        <Messages />
      </ChatProvider>,
    )
    fireEvent.click(screen.getByText('Burst'))
    expect(screen.getByText('43 44 45 46 47 48 49 50')).toBeInTheDocument()
    expect(vi.getTimerCount()).toBe(1)
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    fireEvent.click(screen.getByText('Send'))
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByText('Newer')).toBeInTheDocument()
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps identical translations distinct and cancels all pending timers on clear', () => {
    vi.useFakeTimers()
    const { result } = renderHook(
      () => ({ dispatch: useChatDispatch(), messages: useChatMessages() }),
      {
        wrapper: ChatProvider,
      },
    )
    const message = { message: 'Wave', timestamp: 1 }

    act(() => {
      for (let index = 0; index < 2; index += 1) {
        result.current.dispatch(addChatMessage(message))
      }
    })
    expect(new Set(result.current.messages.map(({ id }) => id)).size).toBe(2)
    act(() => {
      result.current.dispatch({ type: 'clear' })
    })
    expect(result.current.messages).toStrictEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})
