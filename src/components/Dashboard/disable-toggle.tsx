import type { DisableReason } from '@prisma/client'
import { App, Button, Tooltip } from 'antd'
import { useSession } from 'next-auth/react'
import { useEffect } from 'react'
import useSWR from 'swr'

import { Settings } from '@/lib/default-settings'
import { fetcher } from '@/lib/fetcher'
import { getDisableReasonExplanation } from '@/lib/hooks/use-disable-reasons'
import { SETTINGS_SWR_OPTIONS, useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { signOutAfterSync } from '@/lib/session-sync'

import { ControlledTierSwitch } from './Features/tier-switch'

interface BanState {
  banned?: boolean
  disableReason?: DisableReason | null
  disableMetadata?: Record<string, string | undefined>
}

const botuser = process.env.NEXT_PUBLIC_VERCEL_ENV === 'production' ? 'dotabod' : 'dotabod_test'

const Toggle = () => {
  const { data } = useSWR<BanState>('/api/check-ban', fetcher, SETTINGS_SWR_OPTIONS)
  const { data: isDotabodDisabled, updateSetting } = useUpdateSetting(Settings.commandDisable)

  const checkBanOrDisable = isDotabodDisabled || data?.banned === true

  return (
    <Tooltip
      title={
        data?.banned !== true && checkBanOrDisable
          ? 'Click to enable Dotabod and start responding to game events and commands again.'
          : 'Click to disable Dotabod and stop responding to game events and commands'
      }
    >
      <ControlledTierSwitch
        hideTierBadge
        settingKey={Settings.commandDisable}
        label={`Dotabod is ${checkBanOrDisable ? 'disabled' : 'enabled'}`}
        disabled={data?.banned}
        checked={!checkBanOrDisable}
        onChange={(checked) => {
          updateSetting(!checked)
        }}
      />
    </Tooltip>
  )
}

export const DisableToggle = () => {
  const { data } = useSWR<BanState>('/api/check-ban', fetcher, SETTINGS_SWR_OPTIONS)
  const { notification } = App.useApp()
  const user = useSession()?.data?.user
  // Poll while offline so the banner clears once Twitch reports the stream live, instead of
  // waiting for a page reload. Matches SETTINGS_SWR_OPTIONS.dedupingInterval, which would
  // swallow any shorter poll.
  const { data: settingsData } = useSWR<{ stream_online?: boolean }>('/api/settings', fetcher, {
    ...SETTINGS_SWR_OPTIONS,
    refreshInterval: (latest?: { stream_online?: boolean }) =>
      latest?.stream_online === true ? 0 : 60_000,
  })
  const isLive = settingsData?.stream_online

  // Wait for the server. The notice holds the toggle, so closing it early would hide a failure.
  const { confirmed: isDotabodDisabled } = useUpdateSetting(Settings.commandDisable)

  useEffect(() => {
    if (isDotabodDisabled) {
      // Show enhanced notification with disable reason if available
      const disableReason = data?.disableReason
      const disableMetadata = data?.disableMetadata

      let message = 'Dotabod is currently disabled.'
      let description = (
        <div className='space-y-2'>
          <span>
            Click the toggle to enable it. You will not receive any game events or commands until
            you do.
          </span>
          <Toggle />
        </div>
      )

      if (disableReason) {
        const explanation = getDisableReasonExplanation(disableReason, disableMetadata)
        message = explanation.title
        description = (
          <div className='space-y-2'>
            <span>{explanation.description}</span>
            {explanation.action && (
              <span>
                <strong>Action needed:</strong> {explanation.action}
              </span>
            )}
            {disableReason === 'TOKEN_REVOKED' && (
              <Button
                type='primary'
                onClick={() => {
                  void signOutAfterSync({ callbackUrl: '/login?setup-scopes' })
                }}
              >
                Reconnect Twitch
              </Button>
            )}
            <Toggle />
          </div>
        )
      }

      notification.open({
        description,
        duration: 0,
        key: 'dotabod-disabled',
        title: message,
        placement: 'bottomLeft',
        type: 'warning',
      })
    } else {
      notification.destroy('dotabod-disabled')
    }
  }, [isDotabodDisabled, data?.disableReason, data?.disableMetadata, notification])

  useEffect(() => {
    if (data?.banned === true) {
      notification.open({
        description: Boolean(user?.name) && (
          <span>
            <Button
              type='link'
              onClick={() => {
                window.open(
                  `https://www.twitch.tv/popout/${user?.name}/viewercard/${botuser}?popout=`,
                  'mywindow',
                  'menubar=1,resizable=1,width=350,height=250',
                )
              }}
              target='_blank'
            >
              Click here
            </Button>
            <span>to unban Dotabod</span>
          </span>
        ),
        duration: 0,
        key: 'dotabod-banned',
        title: 'Dotabod is disabled because you banned it from the channel.',
        placement: 'bottomLeft',
        type: 'error',
      })
    } else {
      notification.destroy('dotabod-banned')
    }
  }, [data?.banned, notification, user?.name])

  return (
    <div className='space-y-2'>
      <Toggle />
      {isLive === false && (
        <p className='mb-0! text-xs leading-5 font-normal text-gray-400'>
          Stream offline. Go live to connect Steam.
        </p>
      )}
    </div>
  )
}
