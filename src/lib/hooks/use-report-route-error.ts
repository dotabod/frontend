import { captureException } from '@sentry/nextjs'
import { useEffect } from 'react'

/** For the error.tsx files, whose errors no other boundary has reported. */
export const useReportRouteError = (error: Error & { digest?: string }) => {
  useEffect(() => {
    // A digest marks an error from the server, which onRequestError has already reported.
    if (error.digest === undefined) {
      captureException(error)
    }
  }, [error])
}
