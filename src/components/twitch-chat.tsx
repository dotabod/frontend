import { clsx } from 'clsx'

import ModImage from './mod-image'

const TwitchChat = ({
  command = '',
  className = '',
  modOnly = false,
  responses = [],
  response = '',
}: {
  command?: string
  className?: string
  modOnly?: boolean
  responses?: React.ReactNode[]
  response?: React.ReactNode
}) => {
  if (response) {
    responses.push(response)
  }
  return (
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
      <span>
        {responses.map((response, responseIndex) => (
          <div key={`chat-response-${responseIndex}`}>
            <ModImage />
            <span className='chat-bot font-bold text-[#c90909]'>dotabod</span>
            <span className=''>: </span>
            <span className='text-[#EFEFF1]'>{response}</span>
          </div>
        ))}
      </span>
    </div>
  )
}

export default TwitchChat
