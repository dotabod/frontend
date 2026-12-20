import { captureException } from '@sentry/nextjs'
import Image from 'next/image'
import { useState } from 'react'
import useSWR from 'swr'
import { useDebouncedCallback } from 'use-debounce'

import { fetcher } from '@/lib/fetcher'

export interface ChannelOption {
  label: string
  value: string
  image?: string | null
}

const avatar = '/images/hero/default.png'
export const channelLabel = (name: string, image?: string | null) => (
  <div className='flex items-center gap-2'>
    <Image
      unoptimized
      alt='User Profile'
      width={30}
      height={30}
      className='flex rounded-full'
      onError={(event) => {
        if (event.currentTarget.getAttribute('src') !== avatar) {
          event.currentTarget.src = avatar
        }
      }}
      src={image === '' ? avatar : (image ?? avatar)}
    />
    <span>{name}</span>
  </div>
)

export const useChannelSearch = (enabled = true) => {
  const [search, setSearch] = useState('')
  const searchChannels = useDebouncedCallback((value: string) => {
    setSearch(value.trim())
  }, 300)
  const { data: results = [], isLoading: fetching } = useSWR<ChannelOption[], Error>(
    enabled && search ? `/api/get-moderated-channels?search=${encodeURIComponent(search)}` : null,
    fetcher,
    {
      onError: (error) => {
        captureException(error)
      },
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  )
  return { fetching, results, searchChannels }
}
