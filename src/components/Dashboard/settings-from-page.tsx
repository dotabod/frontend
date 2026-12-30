'use client'

import { useEffectEvent, useLayoutEffect, useRef } from 'react'
import { preload, useSWRConfig } from 'swr'
import { z } from 'zod'

import { fetcher } from '@/lib/fetcher'

const path = '/api/settings'

// Null when the server couldn't read them, and a page cut off part way rejects.
const sentOrFetched = async (settings: PromiseLike<string | null>) => {
  try {
    const json = await settings
    if (json !== null) {
      return z.json().parse(JSON.parse(json))
    }
  } catch {
    // Ask the API, as without the copy.
  }
  return await fetcher(path)
}

/**
 * Hands the settings sent with the page to the dashboard's first request for them. They arrive
 * after the page does. Every later request goes to the API as before.
 *
 * Render this before the dashboard, so its effect runs before anything there asks.
 */
// oxlint-disable-next-line sonarjs/function-name -- This is a component, but it only runs an effect and renders nothing.
export const SettingsFromPage = ({ settings }: { settings?: PromiseLike<string | null> }) => {
  const { cache } = useSWRConfig()
  const handedOver = useRef(false)

  const handOver = useEffectEvent(() => {
    // Checkout and the billing portal can return before the payment provider has told us. Those
    // pages keep asking from the browser, which happens later.
    const { pathname, search } = window.location
    const afterPayment =
      pathname === '/dashboard/billing' || new URLSearchParams(search).has('paid')
    // A layout shown again brings a new copy, but the cache may hold changes made since.
    if (settings && !afterPayment && !handedOver.current && cache.get(path)?.data === undefined) {
      handedOver.current = true
      void preload(path, async () => await sentOrFetched(settings))
    }
  })

  useLayoutEffect(() => {
    handOver()
  }, [])

  return null
}
