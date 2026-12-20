import { Tag } from 'antd'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

import type CommandDetail from '@/components/Dashboard/command-detail'

import { TierSwitch } from './tier-switch'

type Command = (typeof CommandDetail)[keyof typeof CommandDetail]

export const CommandRow = ({ command }: { command: Command }) => {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className='px-4'>
      <div className='flex items-center justify-between gap-3'>
        <button
          type='button'
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded)
          }}
          className='group flex min-w-0 flex-1 items-center gap-3 py-4 text-left text-sm'
        >
          <ChevronDown
            aria-hidden
            className='size-4 shrink-0 text-gray-400 group-aria-expanded:rotate-180'
          />
          <span className='flex min-w-0 flex-1 flex-col gap-1 lg:flex-row lg:items-center lg:gap-4'>
            {command.cmd !== '' && (
              <code className='[overflow-wrap:anywhere] text-purple-300 lg:w-40'>
                {command.cmd}
              </code>
            )}
            <span className='text-gray-100'>{command.title}</span>
            <span className='text-xs text-gray-400 lg:mr-6 lg:ml-auto'>
              {command.allowed === 'mods' ? 'Mods & streamer' : 'Everyone'}
            </span>
          </span>
        </button>
        {command.key ? (
          <TierSwitch accessibleName={command.title} settingKey={command.key} />
        ) : (
          <span className='text-xs text-gray-400'>Always on</span>
        )}
      </div>
      {expanded && (
        <div className='space-y-3 pb-5 text-sm text-gray-300 lg:pl-7'>
          <p>{command.description}</p>
          <command.response dark />
          {command.alias && command.alias.length > 0 ? (
            <p>
              Aliases{' '}
              {command.alias.map((alias) => (
                <Tag key={alias}>!{alias}</Tag>
              ))}
            </p>
          ) : null}
        </div>
      )}
    </div>
  )
}

// The public list already knows the streamer's settings. Only mount a command's
// response and aliases while its disclosure is open.
const PublicCommandCard = ({
  command,
  isEnabled,
  isOpen,
  onClose,
}: {
  command: Command
  isEnabled: boolean
  isOpen: boolean
  onClose: () => void
}) => {
  const [expanded, setExpanded] = useState(false)
  const visible = isOpen || expanded
  return (
    <div
      className={`rounded-lg! border border-transparent bg-gray-900 text-sm text-gray-300 shadow-lg transition-[border-color,box-shadow] hover:border-gray-600 hover:shadow-xs hover:shadow-gray-500${
        isEnabled ? '' : ' opacity-50'
      }`}
    >
      <button
        type='button'
        aria-expanded={visible}
        onClick={() => {
          setExpanded(!visible)
          if (isOpen) {
            onClose()
          }
        }}
        className='group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left'
      >
        <ChevronDown
          aria-hidden
          className='size-3 shrink-0 -rotate-90 transition-transform group-aria-expanded:rotate-0'
        />
        <span className='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
          <span>{command.title}</span>
          {command.allowed === 'mods' ? (
            <span className='flex flex-wrap gap-2'>
              <Tag color='green'>Mods</Tag>
              <Tag color='red'>Streamer</Tag>
            </span>
          ) : (
            <Tag>All</Tag>
          )}
        </span>
        {command.key && (
          <span
            className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
              isEnabled
                ? 'bg-green-950 text-green-400 ring-1 ring-green-800'
                : 'bg-gray-800 text-gray-600'
            }`}
          >
            {isEnabled ? 'Enabled' : 'Disabled'}
          </span>
        )}
      </button>
      {visible && (
        <div className='px-4 pb-4'>
          <div className='subtitle'>{command.description}</div>
          <command.response dark />
          {command.cmd !== '' && (
            <div className='py-1'>
              <p className='ms-1'>Command</p>
              <div className='flex flex-wrap gap-2'>
                <div>
                  <Tag>{command.cmd}</Tag>
                </div>
              </div>
            </div>
          )}
          {command.alias && command.alias.length > 0 ? (
            <div className='py-1'>
              <p className='ms-1'>Alias</p>
              <div className='flex flex-wrap gap-2'>
                {command.alias.map((alias) => (
                  <div key={alias}>
                    <Tag>!{alias}</Tag>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}

export default PublicCommandCard
