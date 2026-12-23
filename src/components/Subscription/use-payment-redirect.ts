import { useEffect, useRef, useState } from 'react'

import { reportActionError } from '@/lib/report-error'

type RequestLink = (signal: AbortSignal) => Promise<{ url: string } | { error: string }>

// Bind the redirect to the form or invoice that requested it. A late response
// must not take someone away from a different recipient or payment.
export const usePaymentRedirect = (onError: (message: string) => void) => {
  const pending = useRef<AbortController | null>(null)
  const [opening, setOpening] = useState(false)

  useEffect(
    () => () => {
      pending.current?.abort()
    },
    [],
  )

  const open = async (request: RequestLink) => {
    if (opening || pending.current !== null) {
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setOpening(true)
    const fail = (error: string) => {
      if (!controller.signal.aborted) {
        pending.current = null
        setOpening(false)
        onError(error)
      }
    }
    try {
      const result = await request(controller.signal)
      if ('error' in result) {
        fail(result.error)
      } else if (!controller.signal.aborted) {
        window.location.assign(result.url)
      }
    } catch (error) {
      reportActionError('Could not open the payment page', error)
      fail('Could not open the payment page. Check your connection and try again.')
    }
  }

  return { open, opening }
}
