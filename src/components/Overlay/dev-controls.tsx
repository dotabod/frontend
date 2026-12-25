import { Button, Checkbox, Input, InputNumber, Select } from 'antd'
import type { CheckboxChangeEvent } from 'antd'
import { m, useMotionValue } from 'framer-motion'
import { useRouter } from 'next/router'
import { useRef, useState } from 'react'

import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { isFeatureEnabled } from '@/lib/feature-flags'
import { useIsDevMode } from '@/lib/hooks/use-is-dev-mode'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'

import { addChatMessage } from './chat-queue'
import { useChatDispatch, useChatMessages } from './chat-state'

export const DevControls = ({
  block,
  setBlock,
  showDevImage,
  setShowDevImage,
}: {
  block: blockType
  setBlock: (block: blockType) => void
  showDevImage: boolean
  setShowDevImage: (showDevImage: boolean) => void
}) => {
  const { data: refreshRate, updateSetting } = useUpdateSetting<number>(Settings.lastFmRefreshRate)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const dragStart = useRef({ x: 0, y: 0 })
  const router = useRouter()
  const isDevMode = useIsDevMode()
  const [testChatMessage, setTestChatMessage] = useState('')
  const chatMessages = useChatMessages()
  const dispatchChat = useChatDispatch()

  const handleClearChatMessages = () => {
    dispatchChat({ type: 'clear' })
  }

  const handleTeamChange = (value: 'radiant' | 'dire' | null) => {
    setBlock({ ...block, team: value })
  }

  const handleTypeChange = (value: blockType['type']) => {
    setBlock({ ...block, type: value })
  }

  const handleIntervalChange = (value: number | null) => {
    if (value !== null && value > 0) {
      updateSetting(value)
    }
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStart.current = { x: event.clientX - x.get(), y: event.clientY - y.get() }
  }
  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      x.set(event.clientX - dragStart.current.x)
      y.set(event.clientY - dragStart.current.y)
    }
  }

  const handleShowDevImageChange = (e: CheckboxChangeEvent) => {
    setShowDevImage(e.target.checked)
  }

  const handleDevModeToggle = (e: CheckboxChangeEvent) => {
    if (e.target.checked) {
      window.localStorage.setItem('isDev', 'true')
    } else {
      window.localStorage.removeItem('isDev')
    }

    router.reload()
  }

  const handleReload = () => {
    router.reload()
  }

  const handleAddSampleMessage = (message: string) => {
    dispatchChat(addChatMessage({ message }))
  }

  const handleAddTestChatMessage = () => {
    const message = testChatMessage.trim()
    if (message.length > 0) {
      handleAddSampleMessage(message)
      setTestChatMessage('')
    }
  }

  if (!isDevMode) {
    return null
  }

  return (
    <m.div
      style={{
        left: '1rem',
        position: 'fixed',
        top: '1rem',
        x,
        y,
        zIndex: 50,
      }}
      className='flex flex-col gap-3 rounded-lg bg-gray-900/80 p-4 shadow-lg backdrop-blur-md'
    >
      <button
        type='button'
        aria-label='Drag to move window'
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className='absolute top-0 right-0 left-0 flex h-6 cursor-move touch-none items-center justify-center rounded-t-lg bg-gray-800/50 text-xs text-gray-400 select-none'
      >
        Drag to move
      </button>

      {/* Block controls group */}
      <div className='mt-4 flex flex-col gap-2'>
        <div className='mb-1 text-xs font-semibold tracking-wider text-gray-300 uppercase'>
          Block Controls
        </div>
        <div className='flex gap-2'>
          <Select
            aria-label='Block team'
            value={block.team}
            onChange={handleTeamChange}
            options={[
              { label: 'Radiant', value: 'radiant' },
              { label: 'Dire', value: 'dire' },
              { label: 'None', value: null },
            ]}
            style={{ width: 120 }}
            placeholder='Select team'
          />
          <Select
            aria-label='Block type'
            value={block.type}
            onChange={handleTypeChange}
            options={[
              { label: 'Picks', value: 'picks' },
              { label: 'Playing', value: 'playing' },
              { label: 'Strategy', value: 'strategy' },
              { label: 'Strategy 2', value: 'strategy-2' },
              { label: 'Spectator', value: 'spectator' },
              { label: 'None', value: null },
            ]}
            style={{ width: 120 }}
            placeholder='Select type'
          />
        </div>
      </div>

      {/* LastFM settings group */}
      {isFeatureEnabled('enableLastFmOverlay') && (
        <div className='flex flex-col gap-2'>
          <div className='mb-1 text-xs font-semibold tracking-wider text-gray-300 uppercase'>
            LastFM Settings
          </div>
          <InputNumber
            value={Number.isFinite(refreshRate) ? refreshRate : 30}
            onChange={handleIntervalChange}
            min={1}
            max={300}
            style={{ width: 120 }}
            suffix='sec'
            placeholder='LastFM interval'
          />
        </div>
      )}

      {/* Dev Image Toggle */}
      <div className='mt-2 flex items-center gap-2'>
        <Checkbox
          checked={showDevImage}
          onChange={handleShowDevImageChange}
          className='text-xs text-gray-300'
        >
          Show Dev Image
        </Checkbox>
      </div>

      {/* Dev Mode Toggle */}
      <div className='mt-2 flex items-center gap-2'>
        <Checkbox
          checked={isDevMode}
          onChange={handleDevModeToggle}
          className='text-xs text-gray-300'
        >
          Persist Dev Mode
        </Checkbox>
      </div>

      {/* Reload Button */}
      <Button onClick={handleReload}>Reload Page</Button>

      {/* Chat Messages Testing group */}
      <div className='flex flex-col gap-2'>
        <div className='mb-1 text-xs font-semibold tracking-wider text-gray-300 uppercase'>
          Chat Messages Testing
        </div>
        <div className='flex gap-2'>
          <Input
            value={testChatMessage}
            onChange={(e) => {
              setTestChatMessage(e.target.value)
            }}
            placeholder='Enter test chat message'
            style={{ width: 200 }}
            onPressEnter={handleAddTestChatMessage}
          />
          <Button onClick={handleAddTestChatMessage} size='small'>
            Add Message
          </Button>
        </div>
        <div className='flex gap-2'>
          {/* antd's danger red is 3.57:1 on this panel; red-400 meets the 4.5:1 text contrast. */}
          <Button
            onClick={handleClearChatMessages}
            size='small'
            danger
            style={{ color: '#f87171' }}
          >
            Clear Messages
          </Button>
          <span className='self-center text-xs text-gray-400'>{chatMessages.length} messages</span>
        </div>
        <div className='flex flex-wrap gap-1'>
          <Button
            size='small'
            onClick={() => {
              handleAddSampleMessage('Hello everyone!')
            }}
          >
            Sample 1
          </Button>
          <Button
            size='small'
            onClick={() => {
              handleAddSampleMessage('Good luck team!')
            }}
          >
            Sample 2
          </Button>
          <Button
            size='small'
            onClick={() => {
              handleAddSampleMessage('Nice play!')
            }}
          >
            Sample 3
          </Button>
          <Button
            size='small'
            onClick={() => {
              handleAddSampleMessage('GG WP')
            }}
          >
            Sample 4
          </Button>
        </div>
      </div>
    </m.div>
  )
}

// Dev mode toggle button for development environment
export const DevModeToggle = () => {
  const router = useRouter()
  const isDevMode = useIsDevMode()

  if (typeof process === 'undefined' || process.env.NODE_ENV !== 'development' || isDevMode) {
    return null
  }

  const enableDevMode = () => {
    window.localStorage.setItem('isDev', 'true')
    router.reload()
  }

  return (
    <m.div
      style={{
        bottom: '1rem',
        position: 'fixed',
        right: '1rem',
        zIndex: 50,
      }}
      className='rounded-lg bg-gray-900/80 p-2 shadow-lg backdrop-blur-md'
    >
      <Button type='primary' onClick={enableDevMode}>
        Enable Dev Mode
      </Button>
    </m.div>
  )
}
