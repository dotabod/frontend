import { Alert, Checkbox, Collapse, Spin } from 'antd'
import { clsx } from 'clsx'
import { useState } from 'react'

import CommandDetail from '@/components/Dashboard/command-detail'
import { Settings } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { ControlledTierSwitch } from './tier-switch'

const AUTO_COMMAND_KEYS = [
  'commandNP',
  'commandSmurfs',
  'commandGM',
  'commandLG',
  'commandAvg',
] as const

export const AutoCommandsCard = () => {
  const {
    data: selectedCommands,
    loading,
    isSaving,
    updateSetting,
  } = useUpdateSetting<string[]>(Settings.autoCommandsOnMatchStart)

  // Only enabling an empty selection is a local UI state. Saved selections
  // already include optimistic updates and rollbacks from the settings cache.
  const [selecting, setSelecting] = useState(false)
  const isEnabled = selecting || selectedCommands.length > 0

  const handleCommandToggle = (commandKey: string, checked: boolean) => {
    const newSelected = checked
      ? [...selectedCommands, commandKey]
      : selectedCommands.filter((key) => key !== commandKey)

    setSelecting(false)
    updateSetting(newSelected)
  }

  const handleEnableToggle = (enabled: boolean) => {
    setSelecting(enabled && selectedCommands.length === 0)
    if (!enabled) {
      updateSetting([])
    }
  }

  const rowsDisabled = !isEnabled || isSaving

  return (
    <Card title='Auto commands on match start' feature='autoCommandsOnMatchStart'>
      <div>Send selected commands to chat when your hero loads into the match.</div>

      <div className='mt-5 flex items-center space-x-2'>
        <ControlledTierSwitch
          hideTierBadge
          settingKey={Settings.autoCommandsOnMatchStart}
          checked={isEnabled}
          onChange={handleEnableToggle}
          disabled={loading || isSaving}
          label='Enable auto commands'
        />
      </div>

      {isEnabled && selectedCommands.length === 0 && (
        <Alert className='mt-4' type='info' showIcon title='Select at least one command.' />
      )}

      <div className={clsx(!isEnabled && 'opacity-40', 'mt-6')}>
        <Spin spinning={loading} description='Loading'>
          <Collapse bordered={false} className='bg-transparent'>
            {AUTO_COMMAND_KEYS.map((key) => {
              const command = CommandDetail[key]
              const checked = selectedCommands.includes(key)
              return (
                <Collapse.Panel
                  key={key}
                  className='mb-2 rounded-md! border border-gray-700 bg-gray-800/60'
                  collapsible={rowsDisabled ? 'disabled' : undefined}
                  header={
                    <div className='flex items-center space-x-3'>
                      <Checkbox
                        checked={checked}
                        disabled={rowsDisabled}
                        onClick={(e) => {
                          e.stopPropagation()
                        }}
                        onChange={(e) => {
                          handleCommandToggle(key, e.target.checked)
                        }}
                      />
                      <div className='flex flex-col'>
                        <span className='font-mono text-sm'>{command.cmd}</span>
                        <span className='text-xs text-gray-400'>{command.title}</span>
                      </div>
                    </div>
                  }
                >
                  <div className='mb-2 text-sm text-gray-300'>{command.description}</div>
                  <command.response />
                </Collapse.Panel>
              )
            })}
          </Collapse>
        </Spin>
      </div>
    </Card>
  )
}
