'use client'

import { useEffect } from 'react'
import { z } from 'zod'

import { reloadBrokenOverlay } from '@/lib/chunk-reload'
import { useReportRouteError } from '@/lib/hooks/use-report-route-error'
import type { useUpdateSetting } from '@/lib/hooks/use-update-setting'

/** Nobody can click anything on a stream, so a crashed overlay reloads itself. */
export const useReloadOverlay = (crashed: boolean) => {
  useEffect(() => {
    if (crashed) {
      reloadBrokenOverlay()
    }
  }, [crashed])
}

// The settings route's own answer when it can't read the database. Other failures don't reload: with
// no network, or no Worker, the reload would end on an error page that never tries again.
const serverFailure = z.object({ status: z.literal(500) })

/**
 * SWR gives up after one retry, so an overlay that opened while the database was down would stay
 * blank. Once the settings have loaded, a later failure leaves the page as it is.
 *
 * Returns whether the page is waiting for that reload.
 */
export const useReloadWithoutSettings = ({
  error,
  original,
}: Pick<ReturnType<typeof useUpdateSetting>, 'error' | 'original'>) => {
  const failed = original.settings === undefined && serverFailure.safeParse(error).success
  useReloadOverlay(failed)
  return failed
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
