import { Button, Checkbox, Input, InputNumber, Select } from 'antd'
import type { CheckboxChangeEvent } from 'antd'
import { motion } from 'framer-motion'
import { useRouter } from 'next/router'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Settings } from '@/lib/default-settings'
import type { blockType } from '@/lib/dev-consts'
import { useIsDevMode } from '@/lib/hooks/use-is-dev-mode'
import type { ChatMessage } from '@/lib/hooks/use-socket'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'

export const DevControls = ({
  block,
  setBlock,
  showDevImage,
  setShowDevImage,
  chatMessages,
  setChatMessages,
}: {
  block: blockType
  setBlock: (block: blockType) => void
  showDevImage: boolean
  setShowDevImage: (showDevImage: boolean) => void
  chatMessages: ChatMessage[]
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>
}) => {
  const { data: refreshRate, updateSetting } = useUpdateSetting<number>(Settings.lastFmRefreshRate)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const router = useRouter()
  const isDevMode = useIsDevMode()
  const [devModeEnabled, setDevModeEnabled] = useState(false)
  const [testChatMessage, setTestChatMessage] = useState('')

  // Ref to store timeout IDs for chat message cleanup (same as socket handler)
  const messageTimeoutsRef = useRef<Map<string, NodeJS.Timeout>>(new Map())

  const handleTeamChange = (value: 'radiant' | 'dire' | null) => {
    setBlock({ ...block, team: value })
  }

  const handleTypeChange = (value: blockType['type']) => {
    setBlock({ ...block, type: value })
  }

  const handleIntervalChange = (value: number | null) => {
    if (value) {
      updateSetting(value)
    }
  }

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      setIsDragging(true)
      setDragStart({
        x: e.clientX - position.x,
        y: e.clientY - position.y,
      })
    },
    [position],
  )

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isDragging) {
        setPosition({
          x: e.clientX - dragStart.x,
          y: e.clientY - dragStart.y,
        })
      }
    },
    [isDragging, dragStart],
  )

  const handleMouseUp = useCallback(() => {
    setIsDragging(false)
  }, [])

  const handleShowDevImageChange = (e: CheckboxChangeEvent) => {
    setShowDevImage(e.target.checked)
  }

  const handleDevModeToggle = (e: CheckboxChangeEvent) => {
    const isEnabled = e.target.checked
    setDevModeEnabled(isEnabled)
    const storage = window.localStorage

    if (isEnabled) {
      if (storage && typeof storage.setItem === 'function') {
        storage.setItem('isDev', 'true')
      }
    } else if (storage && typeof storage.removeItem === 'function') {
      storage.removeItem('isDev')
    }

    router.reload()
  }

  const handleReload = () => {
    router.reload()
  }

  const handleAddTestChatMessage = () => {
    if (testChatMessage.trim()) {
      const messageWithTimestamp = {
        message: testChatMessage.trim(),
        timestamp: Date.now(),
      }

      // Add message to state
      setChatMessages((prev: ChatMessage[]) => [...prev.slice(-7), messageWithTimestamp])

      // Set up timeout to remove message after 10 seconds
      const messageId = messageWithTimestamp.timestamp.toString()
      const timeoutId = setTimeout(() => {
        setChatMessages((prev: ChatMessage[]) =>
          prev.filter((msg) => msg.timestamp?.toString() !== messageId),
        )
        messageTimeoutsRef.current.delete(messageId)
        // 10 seconds
      }, 10_000)

      // Store timeout ID for cleanup
      messageTimeoutsRef.current.set(messageId, timeoutId)
      setTestChatMessage('')
    }
  }

  const handleAddSampleMessage = (message: string) => {
    const messageWithTimestamp = {
      message,
      timestamp: Date.now(),
    }

    // Add message to state
    setChatMessages((prev: ChatMessage[]) => [...prev.slice(-7), messageWithTimestamp])

    // Set up timeout to remove message after 10 seconds
    const messageId = messageWithTimestamp.timestamp.toString()
    const timeoutId = setTimeout(() => {
      setChatMessages((prev: ChatMessage[]) =>
        prev.filter((msg) => msg.timestamp?.toString() !== messageId),
      )
      messageTimeoutsRef.current.delete(messageId)
      // 10 seconds
    }, 10_000)

    // Store timeout ID for cleanup
    messageTimeoutsRef.current.set(messageId, timeoutId)
  }

  const handleClearChatMessages = () => {
    // Clear all timeouts
    messageTimeoutsRef.current.forEach((timeoutId) => {
      clearTimeout(timeoutId)
    })
    messageTimeoutsRef.current.clear()

    // Clear messages
    setChatMessages([])
  }

  useEffect(() => {
    setDevModeEnabled(isDevMode)
  }, [isDevMode])

  useEffect(() => {
    if (!isDragging) {
      return
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, handleMouseMove, handleMouseUp])

  useEffect(() => {
    const timeouts = messageTimeoutsRef.current
    return () => {
      timeouts.forEach((timeoutId) => {
        clearTimeout(timeoutId)
      })
      timeouts.clear()
    }
  }, [])

  if (!isDevMode) {
    return null
  }

  return (
    <motion.div
      style={{
        left: '1rem',
        position: 'fixed',
        top: '1rem',
        transform: `translate(${position.x}px, ${position.y}px)`,
        zIndex: 50,
      }}
      className='flex flex-col gap-3 rounded-lg bg-gray-900/80 p-4 shadow-lg backdrop-blur-md'
    >
      <div
        role='button'
        tabIndex={0}
        aria-label='Drag to move window'
        onMouseDown={handleMouseDown}
        className='absolute top-0 right-0 left-0 flex h-6 cursor-move items-center justify-center rounded-t-lg bg-gray-800/50 text-xs text-gray-400 select-none'
      >
        Drag to move
      </div>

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
      <div className='flex flex-col gap-2'>
        <div className='mb-1 text-xs font-semibold tracking-wider text-gray-300 uppercase'>
          LastFM Settings
        </div>
        <InputNumber
          value={typeof refreshRate === 'number' ? refreshRate : 30}
          onChange={handleIntervalChange}
          min={1}
          max={300}
          style={{ width: 120 }}
          addonAfter='sec'
          placeholder='LastFM interval'
        />
      </div>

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
          checked={devModeEnabled}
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
    </motion.div>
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
    const storage = window.localStorage
    if (storage && typeof storage.setItem === 'function') {
      storage.setItem('isDev', 'true')
    }

    router.reload()
  }

  return (
    <motion.div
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
    </motion.div>
  )
}
