import { App } from 'antd'
import { useState } from 'react'
import { z } from 'zod'

import { reportActionError } from '@/lib/report-error'

const PORTAL_FALLBACK_ERROR = "We couldn't open Stripe billing. Try again in a moment."

// Opens the card form directly instead of the portal's overview.
type PortalFlow = 'payment_method_update'

const portalResult = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
  guidance: z.string().optional(),
  url: z.string().optional(),
})

const readPortal = async (response: Response) => {
  try {
    const result: unknown = await response.json()
    return portalResult.safeParse(result).data
  } catch {
    return null
  }
}

/** Sends the signed-in user to their own Stripe billing portal. */
export const useBillingPortal = () => {
  const { message } = App.useApp()
  const [isLoading, setIsLoading] = useState(false)

  const openPortal = async (flow?: PortalFlow) => {
    try {
      const response = await fetch('/api/stripe/portal', {
        method: 'POST',
        ...(flow !== undefined && {
          body: JSON.stringify({ flow }),
          headers: { 'Content-Type': 'application/json' },
        }),
      })

      const payload = await readPortal(response)

      if (!response.ok) {
        if (payload?.code === 'NO_STRIPE_CUSTOMER') {
          message.info(
            payload?.guidance ??
              "We don't have a Stripe billing profile on file for your account. Contact support if you're still being charged.",
          )
          return
        }

        message.error(payload?.guidance ?? payload?.error ?? PORTAL_FALLBACK_ERROR)
        return
      }

      if (payload?.url === undefined || payload.url === '') {
        message.error("Stripe didn't return a billing URL. Try again in a moment.")
        return
      }

      window.location.href = payload.url
    } catch (error) {
      reportActionError('Could not open the billing portal', error)
      message.error(PORTAL_FALLBACK_ERROR)
    }
  }

  const handlePortalAccess = async (flow?: PortalFlow) => {
    setIsLoading(true)
    await openPortal(flow).finally(() => {
      setIsLoading(false)
    })
  }

  return { handlePortalAccess, isLoading }
}
