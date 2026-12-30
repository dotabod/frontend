'use client'

import NextError from 'next/error'
import { usePathname } from 'next/navigation'

import { useReloadOverlay } from '@/components/Overlay/overlay-error'
import { useReportRouteError } from '@/lib/hooks/use-report-route-error'
import { isOverlayPath } from '@/lib/overlay-path'

export interface ErrorPageProps {
  error: Error & { digest?: string }
}

const ErrorPage = ({ error }: ErrorPageProps) => {
  // Reached on a stream when the overlay's own layout fails, above the group's error.tsx.
  const onStream = isOverlayPath(usePathname())
  useReportRouteError(error)
  useReloadOverlay(onStream)
  if (onStream) {
    return null
  }

  return (
    <>
      <title>500: Internal Server Error</title>
      <NextError statusCode={500} />
    </>
  )
}

export default ErrorPage
