'use client'

import { App, Button } from 'antd'
import { Loader2Icon } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useSWRConfig } from 'swr'
import { z } from 'zod'

import { usePaymentRedirect } from '@/components/Subscription/use-payment-redirect'
import { trackCheckout } from '@/lib/track-checkout'

import { BillingNotice } from './billing-notice'

const Spinner = () => <Loader2Icon size={16} className='animate-spin' />

const tones = {
  cancelled: 'error',
  error: 'error',
  expired: 'warning',
  processing: 'info',
  success: 'success',
  unknown: 'info',
  warning: 'warning',
} as const

const paymentSchema = z.object({
  amount: z.number(),
  chargeId: z.string(),
  currency: z.string(),
  invoice: z.object({ number: z.string().nullish() }),
  invoiceId: z.string(),
  statusInfo: z.object({
    canRetry: z.boolean(),
    description: z.string(),
    message: z.string(),
    type: z.enum(['processing', 'success', 'error', 'cancelled', 'warning', 'expired', 'unknown']),
  }),
})

type PaymentResult = z.infer<typeof paymentSchema> | { error: string; retry: boolean }
const serviceError = z.object({ error: z.string().min(1) })
const paymentLink = z.object({ url: z.url({ protocol: /^https$/u }) })

const readPayment = async (response: Response, invoiceId: string): Promise<PaymentResult> => {
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    return {
      error: serviceError.safeParse(body).data?.error ?? "We couldn't reach the payment service.",
      retry: response.status >= 500 || response.status === 429,
    }
  }
  const result = paymentSchema.safeParse(body)
  if (!result.success || result.data.invoiceId !== invoiceId) {
    return { error: "We couldn't verify the status of this invoice.", retry: false }
  }
  return result.data
}

const shouldPoll = (result: PaymentResult) =>
  'error' in result ? result.retry : result.statusInfo.type === 'processing'

const scheduleRefresh = (refresh: () => void) => {
  const checkWhenVisible = () => {
    if (document.hidden) {
      document.addEventListener('visibilitychange', checkWhenVisible)
    } else {
      refresh()
    }
  }
  const timeout = window.setTimeout(checkWhenVisible, 30_000)
  return () => {
    window.clearTimeout(timeout)
    document.removeEventListener('visibilitychange', checkWhenVisible)
  }
}

// A button click and a timer both start the same check. Only a settled, pending
// invoice (or transient network error) can schedule another one.
const usePaymentStatus = (invoiceId: string) => {
  const { mutate } = useSWRConfig()
  const [result, setResult] = useState<PaymentResult>()
  const [checking, setChecking] = useState(true)

  // oxlint-disable-next-line react-doctor/no-set-state-after-await-in-effect -- check() stops when this effect's AbortController is aborted.
  useEffect(() => {
    const controller = new AbortController()
    const check = async () => {
      let next: PaymentResult
      try {
        const response = await fetch(
          `/api/payment-status?invoiceId=${encodeURIComponent(invoiceId)}`,
          {
            signal: controller.signal,
          },
        )
        next = await readPayment(response, invoiceId)
      } catch {
        next = {
          error: "We couldn't reach the payment service. Check your connection.",
          retry: true,
        }
      }
      if (controller.signal.aborted) {
        return
      }
      setResult(next)
      setChecking(false)
      if ('statusInfo' in next && next.statusInfo.type === 'success') {
        // Activation may have happened after the dashboard loaded its plan.
        void mutate('/api/settings')
      }
    }
    let cancel: (() => void) | undefined
    if (checking) {
      // Let a synchronous unmount or Strict Mode replay cancel before sending the request.
      queueMicrotask(() => {
        if (!controller.signal.aborted) {
          void check()
        }
      })
    } else if (result !== undefined && shouldPoll(result)) {
      cancel = scheduleRefresh(() => {
        setChecking(true)
      })
    }
    return () => {
      controller.abort()
      cancel?.()
    }
  }, [checking, invoiceId, mutate, result])

  const refresh = () => {
    setChecking(true)
  }
  return { checking, refresh, result }
}

const readPaymentLink = async (response: Response) => {
  const body: unknown = await response.json()
  const link = paymentLink.safeParse(body)
  if (response.ok && link.success) {
    return link.data
  }
  return { error: serviceError.safeParse(body).data?.error ?? 'Try again or contact support.' }
}

const requestPaymentLink = async (signal: AbortSignal) => {
  const response = await fetch('/api/stripe/crypto-invoice', { method: 'POST', signal })
  return await readPaymentLink(response)
}

const NewPaymentLink = () => {
  const { notification } = App.useApp()
  const { open, opening } = usePaymentRedirect((description) => {
    notification.error({
      description,
      title: 'Could not refresh payment link',
      placement: 'bottomRight',
    })
  })
  return (
    <Button
      size='small'
      disabled={opening}
      loading={opening}
      onClick={() => {
        void open(requestPaymentLink)
      }}
    >
      Get a new payment link
    </Button>
  )
}

const InvoiceStatus = ({ invoiceId, dismiss }: { invoiceId: string; dismiss: () => void }) => {
  const { checking, refresh, result } = usePaymentStatus(invoiceId)
  const dismissButton = (
    <Button size='small' type='text' onClick={dismiss}>
      Dismiss
    </Button>
  )

  if (result === undefined) {
    return (
      <BillingNotice
        tone='info'
        icon={<Spinner />}
        title='Checking your payment'
        action={dismissButton}
      >
        We’ll update this page as your crypto payment is confirmed.
      </BillingNotice>
    )
  }

  if ('error' in result) {
    return (
      <BillingNotice
        tone='error'
        title="We couldn't check your payment"
        action={
          <div className='flex flex-wrap gap-2'>
            <Button size='small' onClick={refresh} disabled={checking} loading={checking}>
              Try again
            </Button>
            {dismissButton}
          </div>
        }
      >
        {result.error}
      </BillingNotice>
    )
  }

  const { statusInfo } = result
  const processing = statusInfo.type === 'processing'
  return (
    <BillingNotice
      tone={tones[statusInfo.type]}
      icon={processing ? <Spinner /> : undefined}
      title={statusInfo.message}
      action={
        <div className='flex flex-wrap gap-2'>
          {statusInfo.canRetry && <NewPaymentLink />}
          {processing && (
            <Button size='small' onClick={refresh} disabled={checking} loading={checking}>
              Refresh status
            </Button>
          )}
          {dismissButton}
        </div>
      }
    >
      <p>{statusInfo.description}</p>
      <dl className='mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs opacity-80'>
        <dt>Invoice</dt>
        <dd className='wrap-anywhere'>{result.invoice.number ?? invoiceId}</dd>
        <dt>Amount</dt>
        <dd>
          {result.amount} {result.currency.toUpperCase()}
        </dd>
        <dt>Charge ID</dt>
        <dd className='wrap-anywhere'>{result.chargeId}</dd>
      </dl>
    </BillingNotice>
  )
}

const dismiss = () => {
  window.history.replaceState(null, '', '/dashboard/billing')
}

export const PaymentStatusAlert = () => {
  const searchParams = useSearchParams()
  const unfinished = searchParams.get('paid') === 'false'
  useEffect(() => {
    if (unfinished) {
      trackCheckout('checkout_unfinished')
    }
  }, [unfinished])

  if (unfinished) {
    return (
      <BillingNotice
        tone='info'
        title='Checkout didn’t finish'
        action={
          <Button size='small' type='text' onClick={dismiss}>
            Dismiss
          </Button>
        }
      >
        Check your current plan below before trying again. If you already paid, contact support with
        your receipt.
      </BillingNotice>
    )
  }
  if (searchParams.get('payment') !== 'processing' || searchParams.get('crypto') !== 'true') {
    return null
  }
  const [invoice = '', ...otherInvoices] = searchParams.getAll('invoice')
  if (invoice === '' || otherInvoices.length > 0) {
    return null
  }
  return <InvoiceStatus key={invoice} invoiceId={invoice} dismiss={dismiss} />
}
