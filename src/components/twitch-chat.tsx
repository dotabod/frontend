import { clsx } from 'clsx'
import { isValidElement } from 'react'

import ModImage from './mod-image'

// Plain preview lines occupy fixed slots. Preserve explicit keys on rich replies.
const replyKey = (message: React.ReactNode, slot: number) =>
  isValidElement(message) && message.key !== null ? message.key : `chat-response-${slot}`

const ChatReply = ({ children }: { children: React.ReactNode }) => (
  <div>
    <ModImage />
    <span className='chat-bot font-bold text-[#c90909]'>dotabod</span>
    <span>: </span>
    <span className='text-[#EFEFF1]'>{children}</span>
  </div>
)

const TwitchChat = ({
  command = '',
  className = '',
  modOnly = false,
  responses,
  response,
}: {
  command?: string
  className?: string
  modOnly?: boolean
  responses?: readonly React.ReactNode[]
  response?: React.ReactNode
}) => (
  <div
    className={clsx(
      className,
      'twitch-chat mt-2 max-w-xs rounded-sm border border-gray-700 p-2 text-sm',
    )}
  >
    {command && (
      <span>
        {modOnly && <ModImage />}
        <span className='chat-viewer font-bold text-[#8a2be2]'>techleed</span>
        <span className='me-1'>: </span>
        <span>{command}</span>
      </span>
    )}
    {responses?.map((message, index) => (
      <ChatReply key={replyKey(message, index)}>{message}</ChatReply>
    ))}
    {Boolean(response) && <ChatReply>{response}</ChatReply>}
  </div>
)

export default TwitchChat
