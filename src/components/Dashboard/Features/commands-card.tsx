import { Collapse, Tag } from 'antd'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

import type CommandDetail from '@/components/Dashboard/command-detail'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'

import { TierSwitch } from './tier-switch'

type Command = (typeof CommandDetail)[keyof typeof CommandDetail]

const CommandRow = ({ command }: { command: Command }) => {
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
            {command.cmd && (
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

const CommandsCard = ({
  id,
  command,
  readonly = false,
  publicIsEnabled,
  isOpen,
  onClose,
}: {
  readonly?: boolean
  id: string
  command: Command
  publicIsEnabled?: boolean
  publicLoading?: boolean
  isOpen?: boolean
  onClose?: () => void
}): React.ReactNode => {
  const { data: isEnabled } = useUpdateSetting(command.key)
  if (!readonly) {
    return <CommandRow command={command} />
  }

  return (
    <Collapse
      bordered={false}
      className='bg-transparent'
      activeKey={isOpen ? [id] : undefined}
      onChange={(keys) => {
        if (isOpen && !keys.includes(id)) {
          onClose?.()
        }
      }}
    >
      <Collapse.Panel
        className={`rounded-lg! border border-transparent bg-gray-900 p-5 text-sm text-gray-300 shadow-lg transition-all hover:border hover:border-gray-600 hover:shadow-xs hover:shadow-gray-500${
          (publicIsEnabled ?? isEnabled) ? '' : ' opacity-50'
        }`}
        style={{ padding: 0 }}
        header={
          <div className='flex items-center justify-between gap-3'>
            <div className='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
              <span>{command.title}</span>
              <div>
                {command.allowed === 'mods' && (
                  <div className='flex flex-wrap gap-2'>
                    <Tag color='green'>Mods</Tag>
                    <Tag color='red'>Streamer</Tag>
                  </div>
                )}
                {command.allowed === 'all' && <Tag>All</Tag>}
              </div>
            </div>
            {command.key && (
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
                  (publicIsEnabled ?? isEnabled)
                    ? 'bg-green-950 text-green-400 ring-1 ring-green-800'
                    : 'bg-gray-800 text-gray-600'
                }`}
              >
                {(publicIsEnabled ?? isEnabled) ? 'Enabled' : 'Disabled'}
              </span>
            )}
          </div>
        }
        key={id}
      >
        <div className='subtitle'>{command.description}</div>
        {command.response && <command.response dark />}
        {command.cmd && (
          <div className='py-1'>
            <p className='ms-1'>Command</p>
            <div className='flex flex-wrap gap-2'>
              <div>
                <Tag>{command.cmd}</Tag>
              </div>
            </div>
          </div>
        )}
        {command.alias?.length ? (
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
      </Collapse.Panel>
    </Collapse>
  )
}

export default CommandsCard
