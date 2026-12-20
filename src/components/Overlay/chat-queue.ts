import type { ChatMessage } from '@/lib/hooks/use-socket'

const messageLimit = 8
const messageLifetime = 10_000

export interface QueuedMessage {
  id: number
  message: string
  timestamp: number
  expiresAt: number
}

interface ChatState {
  messages: QueuedMessage[]
  nextId: number
}

export type ChatAction =
  | { type: 'add'; data: ChatMessage; receivedAt: number }
  | { type: 'expire'; now: number }
  | { type: 'clear' }

export const addChatMessage = (data: ChatMessage): ChatAction => ({
  data,
  receivedAt: Date.now(),
  type: 'add',
})

export const chatReducer = ({ messages, nextId }: ChatState, action: ChatAction): ChatState => {
  if (action.type === 'clear') {
    return { messages: [], nextId }
  }
  if (action.type === 'expire') {
    return { messages: messages.filter(({ expiresAt }) => expiresAt > action.now), nextId }
  }

  // Two translations can have the same text and timestamp. Give each a
  // unique key for React and expire it relative to its arrival on this client.
  const { data, receivedAt } = action
  const message = {
    expiresAt: receivedAt + messageLifetime,
    id: nextId,
    message: data.message,
    timestamp: data.timestamp ?? receivedAt,
  }
  return { messages: [...messages.slice(1 - messageLimit), message], nextId: nextId + 1 }
}
