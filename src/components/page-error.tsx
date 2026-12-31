'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

import { ErrorFallback } from '@/components/error-boundary'
import { useReportRouteError } from '@/lib/hooks/use-report-route-error'

export interface PageErrorProps {
  error: Error & { digest?: string }
  reset?: () => void
}

/** The error.tsx of a page inside a shell. The sidebar or header around it stays. */
export const PageError = ({ error, reset }: PageErrorProps) => {
  useReportRouteError(error)
  const router = useRouter()
  const [retrying, startTransition] = useTransition()

  // Next passes a retry() that does this. vinext passes only reset(), which would show the same
  // failed server data again, and nothing at all when the server rendered the error.
  const retry = () => {
    startTransition(() => {
      router.refresh()
      reset?.()
    })
  }

  return <ErrorFallback onReset={retry} retrying={retrying} />
}

/** For the marketing and streamer pages, whose main area has no padding of its own. */
export const SitePageError = (props: PageErrorProps) => (
  <div className='mx-auto w-full max-w-3xl px-4 py-16 sm:px-6'>
    <PageError {...props} />
  </div>
)
