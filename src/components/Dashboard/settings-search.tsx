'use client'

import { Empty, Input, List, Popover, Typography } from 'antd'
import type { InputRef } from 'antd'
import { clsx } from 'clsx'
import { ChevronRight, CornerDownRight, Search, Settings } from 'lucide-react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { startTransition, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

import type { NavIcon } from '@/components/Dashboard/navigation'
import type { SettingMetadata } from '@/lib/settings-metadata'

import { isNavResult, searchSettings } from './search-settings'
import type { SearchResult } from './search-settings'

const highlightSection = (section: string) => {
  const element = document.querySelector(`#${CSS.escape(section)}`)
  if (!element) {
    return
  }
  element.scrollIntoView({ behavior: 'smooth', block: 'center' })
  const classes = ['ring-2', 'ring-blue-500', 'ring-offset-2']
  element.classList.add(...classes)
  window.setTimeout(() => {
    element.classList.remove(...classes)
  }, 2000)
}

const categoryLabels: Record<SettingMetadata['category'], string> = {
  advanced: 'Advanced',
  bets: 'Bets',
  chat: 'Chat',
  commands: 'Commands',
  display: 'Display',
  mmr: 'MMR',
  obs: 'OBS',
  overlay: 'Overlay',
  setup: 'Setup',
  stream: 'Stream',
}

export const SettingsSearch = () => {
  const router = useRouter()
  const { data: session } = useSession()
  const isAdmin = session?.user?.role === 'admin'
  const isImpersonating = Boolean(session?.user?.isImpersonating)
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [destination, setDestination] = useState<{ section?: string }>()
  const searchInputRef = useRef<InputRef>(null)
  const listContainerRef = useRef<HTMLDivElement>(null)
  const {
    ordered: orderedResults,
    pages: navResults,
    results: settingResults,
  } = searchSettings(query, isAdmin, isImpersonating)

  const navigateToSetting = (result: SearchResult) => {
    setIsOpen(false)
    setQuery('')
    if (isNavResult(result) && result.external) {
      window.open(result.page.path, '_blank', 'noopener,noreferrer')
      return
    }
    const { path, section } = result.page
    startTransition(() => {
      router.push(path)
      // React shows this together with the new page, so the section exists by then.
      setDestination({ section })
    })
  }

  useEffect(() => {
    const section = destination?.section ?? ''
    const frame = window.requestAnimationFrame(() => {
      if (section !== '') {
        highlightSection(section)
      }
    })
    return () => {
      window.cancelAnimationFrame(frame)
    }
  }, [destination])

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      setIsOpen(false)
      searchInputRef.current?.blur()
      return
    }
    const count = orderedResults.length
    if (count === 0) {
      return
    }
    // Enter accepts a suggestion while an input method is composing text.
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      navigateToSetting(orderedResults[selectedIndex] ?? orderedResults[0])
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = (selectedIndex + step + count) % count
      // Read the current list before changing the selected row. Native "nearest"
      // leaves fully visible results in place, even when an arrow key repeats.
      const row = listContainerRef.current?.querySelector(`[data-index="${next}"]`)
      row?.scrollIntoView({ block: 'nearest' })
      setSelectedIndex(next)
    }
  }

  // Global keyboard shortcut (Ctrl/Cmd + K)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
        setIsOpen(true)
      }
    }

    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown)
    }
  }, [])

  // data-index spans both sections so it stays in sync with keyboard selection
  // (navResults/settingResults are the same split orderedResults uses).
  const renderRow = (result: SearchResult, index: number) => {
    const Icon: NavIcon = isNavResult(result) ? (result.icon ?? CornerDownRight) : Settings
    const categoryLabel = isNavResult(result) ? null : categoryLabels[result.category]
    const description = isNavResult(result) ? null : result.description

    return (
      <List.Item
        key={result.key}
        data-index={index}
        className={clsx(
          'mx-2 cursor-pointer rounded-md transition-colors',
          selectedIndex === index && 'bg-gray-700',
        )}
        onClick={() => {
          navigateToSetting(result)
        }}
        onMouseMove={() => {
          if (selectedIndex !== index) {
            setSelectedIndex(index)
          }
        }}
        style={{
          backgroundColor: selectedIndex === index ? 'var(--color-gray-700)' : 'transparent',
          margin: '0 8px',
          padding: '8px 12px',
        }}
      >
        <List.Item.Meta
          avatar={<Icon className='h-4 w-4 text-gray-400' />}
          title={
            <div className='flex items-center justify-between gap-2'>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                <span className='text-sm text-gray-100'>{result.label}</span>
                {categoryLabel !== null && (
                  <span className='text-xs text-gray-400'>{categoryLabel}</span>
                )}
              </div>
              <ChevronRight className='h-4 w-4 shrink-0 text-gray-400 rtl:rotate-180' />
            </div>
          }
          description={
            (description ?? '') ? (
              <span className='text-xs text-gray-300'>{description}</span>
            ) : null
          }
        />
      </List.Item>
    )
  }

  const searchResultsContent = (() => {
    if (!isOpen) {
      return null
    }

    if (query && orderedResults.length === 0) {
      return (
        <div style={{ maxWidth: 'calc(100dvw - 2rem)', width: 400 }}>
          <Empty
            image={<Settings className='mx-auto h-8 w-8 text-gray-400' />}
            description={
              <div className='text-center'>
                <p className='text-sm text-gray-300'>No results found for &quot;{query}&quot;</p>
                <p className='mt-1 text-xs text-gray-400'>Try searching with different keywords</p>
              </div>
            }
          />
        </div>
      )
    }

    if (orderedResults.length === 0) {
      return null
    }

    return (
      <div
        ref={listContainerRef}
        style={{ maxHeight: 384, maxWidth: 'calc(100dvw - 2rem)', overflow: 'auto', width: 400 }}
      >
        {navResults.length > 0 && (
          <>
            <Typography.Text className='block px-3 py-1 text-xs font-medium text-gray-400'>
              Go to…
            </Typography.Text>
            <List
              size='small'
              dataSource={navResults}
              renderItem={(result, index) => renderRow(result, index)}
            />
          </>
        )}
        {settingResults.length > 0 && (
          <>
            <Typography.Text className='block px-3 py-1 text-xs font-medium text-gray-400'>
              Search Results
            </Typography.Text>
            <List
              size='small'
              dataSource={settingResults}
              renderItem={(result, index) => renderRow(result, navResults.length + index)}
            />
          </>
        )}
      </div>
    )
  })()

  return (
    <div className='mx-auto flex w-full max-w-md'>
      <Popover
        content={searchResultsContent}
        trigger='click'
        open={isOpen && Boolean(query)}
        onOpenChange={setIsOpen}
        placement='bottomLeft'
      >
        <Input
          ref={searchInputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelectedIndex(0)
            setIsOpen(true)
          }}
          onFocus={() => {
            setIsOpen(true)
          }}
          onKeyDown={handleInputKeyDown}
          aria-label='Search settings'
          placeholder='Search'
          size='large'
          prefix={
            <Search size={17} aria-hidden className='me-1 hidden text-gray-400 min-[360px]:block' />
          }
          suffix={
            <kbd className='hidden rounded border border-white/15 px-1.5 py-0.5 font-sans text-xs text-gray-400 lg:block'>
              ⌘K
            </kbd>
          }
          className='rounded-lg! border-white/10! bg-gray-950/60! text-sm! focus-within:border-purple-400! hover:border-white/20!'
        />
      </Popover>
    </div>
  )
}
