import { createContext, useContext, useEffect, useReducer } from 'react'
import type { Dispatch, EffectCallback, ReactNode } from 'react'

import { chatReducer } from './chat-queue'
import type { ChatAction, QueuedMessage } from './chat-queue'

const Messages = createContext<QueuedMessage[]>([])
const UpdateMessages = createContext<Dispatch<ChatAction> | null>(null)

export const useChatMessages = () => useContext(Messages)

export const useChatDispatch = () => {
  const dispatch = useContext(UpdateMessages)
  if (dispatch === null) {
    throw new Error('The overlay chat provider is missing.')
  }
  return dispatch
}

// The socket publishes messages, but only the chat layer and developer panel
// display them. Keep the rest of the overlay out of the chat update path.
export const ChatProvider = ({ children }: { children: ReactNode }) => {
  const [{ messages }, dispatch] = useReducer(chatReducer, { messages: [], nextId: 1 })
  const deadline = messages[0]?.expiresAt

  // A burst of translations only needs one timer for the oldest visible entry.
  useEffect((): ReturnType<EffectCallback> => {
    if (deadline === undefined) {
      return
    }

    const timer = setTimeout(
      () => {
        dispatch({ now: Math.max(deadline, Date.now()), type: 'expire' })
      },
      Math.max(0, deadline - Date.now()),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [deadline])

  return (
    <UpdateMessages value={dispatch}>
      <Messages value={messages}>{children}</Messages>
    </UpdateMessages>
  )
}
