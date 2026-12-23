import { Tooltip } from 'antd'
import { clsx } from 'clsx'

import { defaultSettings, Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { chatterInfo } from './chatter-info'
import DotabodChatter from './dotabod-chatter'
import { ControlledTierSwitch, TierSwitch } from './tier-switch'

type ChatterId = keyof typeof chatterInfo
const isChatter = (key: string): key is ChatterId => Object.hasOwn(chatterInfo, key)

const groups = new Map<string, ChatterId[]>()
for (const id of Object.keys(chatterInfo)) {
  if (isChatter(id)) {
    const { category } = chatterInfo[id]
    const items = groups.get(category) ?? []
    items.push(id)
    groups.set(category, items)
  }
}

const ChatterCard = () => {
  const isEnabled = useSettingEnabled(Settings.chatter)
  const { data: dbChatters, updateSetting: updateChatters } = useUpdateSetting<
    Record<string, { enabled: boolean }>
  >(Settings.chatters)

  return (
    <>
      <Card>
        <div className='title'>
          <h3>Match announcements</h3>
        </div>

        <div id='chatter-toggle' className='flex items-center space-x-4'>
          <TierSwitch settingKey={Settings.chatter} label='Post match updates in Twitch chat' />
        </div>
      </Card>

      <div
        className={clsx(
          !isEnabled && 'opacity-70',
          'mt-4 grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2',
        )}
      >
        <DotabodChatter />
        {[...groups].map(([categoryName, ids]) => (
          <Card key={categoryName} title={categoryName}>
            <div className='divide-y divide-gray-800 [&>div]:py-3'>
              {ids.map((id) => (
                <div key={id} id={`chatters.${id}`}>
                  <Tooltip title={chatterInfo[id].tooltip} placement='left'>
                    <div className='flex items-start gap-3 [overflow-wrap:anywhere]'>
                      <ControlledTierSwitch
                        settingKey={`chatters.${id}`}
                        accessibleName={chatterInfo[id].tooltip || id}
                        disabled={!isEnabled}
                        checked={dbChatters[id]?.enabled ?? defaultSettings.chatters[id].enabled}
                        onChange={(checked) => {
                          updateChatters({
                            ...dbChatters,
                            [id]: {
                              enabled: checked,
                            },
                          })
                        }}
                      />
                      <span>{chatterInfo[id].message}</span>
                    </div>
                  </Tooltip>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  )
}

export default ChatterCard
