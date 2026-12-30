'use client'

import { useEffect } from 'react'

import { reloadBrokenOverlay } from '@/lib/chunk-reload'
import { useReportRouteError } from '@/lib/hooks/use-report-route-error'

/** Nobody can click anything on a stream, so a crashed overlay reloads itself. */
export const useReloadOverlay = (crashed: boolean) => {
  useEffect(() => {
    if (crashed) {
      reloadBrokenOverlay()
    }
  }, [crashed])
}

// oxlint-disable-next-line sonarjs/function-name -- This is a component, but it only runs an effect and renders nothing.
export const ReloadOverlay = () => {
  useReloadOverlay(true)
  return null
}

/** The error.tsx of the pages OBS loads. It shows nothing. */
// oxlint-disable-next-line sonarjs/function-name -- This is a component that only runs effects and renders nothing.
export const OverlayError = ({ error }: { error: Error & { digest?: string } }) => {
  // Report first: effects run in this order, and the first reload is immediate.
  useReportRouteError(error)
  useReloadOverlay(true)
  return null
}
