import type { App } from 'antd'
import { useEffect, useEffectEvent } from 'react'

// Fallback for a missed `refresh-settings` push. A longer interval leaves the offline notice on a
// live broadcast for longer; a shorter one makes every offline overlay request settings more often.
const OFFLINE_SETTINGS_REFRESH_MS = 120_000

const StreamOfflineMessage = () => (
  <div>
    <div>
      Dotabod is disabled until you go live on Twitch. Not streaming on Twitch? Type !online in your
      Twitch chat to enable Dotabod.
    </div>
    <div className='mt-2 text-sm'>
      Note: Steam account connection also requires your stream to be online.
    </div>
  </div>
)

type StreamStatus = boolean | undefined

export const useStreamOfflineNotification = (
  streamOnline: StreamStatus,
  notification: ReturnType<typeof App.useApp>['notification'],
  refreshSettings: () => void,
) => {
  const refresh = useEffectEvent(refreshSettings)

  useEffect(() => {
    let refreshTimer: number | undefined
    if (streamOnline === false) {
      notification.open({
        description: <StreamOfflineMessage />,
        duration: 0,
        key: 'stream-offline',
        title: 'Twitch stream is offline',
        placement: 'bottomLeft',
        type: 'error',
      })

      refreshTimer = window.setInterval(() => {
        refresh()
      }, OFFLINE_SETTINGS_REFRESH_MS)
    }
    return () => {
      if (refreshTimer !== undefined) {
        window.clearInterval(refreshTimer)
        notification.destroy('stream-offline')
      }
    }
  }, [streamOnline, notification])
}
