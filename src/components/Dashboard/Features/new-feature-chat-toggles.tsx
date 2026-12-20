import type { ReactNode } from 'react'

import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { ControlledTierSwitch } from './tier-switch'

// New-feature chat toggles (cosmetic-set announcements, team smoke alerts). They follow the
// autoOptInNewFeatures master until the streamer makes an explicit choice — the same rule as
// the What's New card (see entryToggleChecked), so a plain TierSwitch would mis-render the
// tri-state `null` default as "off". This gives the toggles a permanent home on the Chat
// features page; they previously lived ONLY in What's New, where streamers couldn't find them.
const MasterFollowingToggle = ({
  settingKey,
  label,
  description,
}: {
  settingKey: typeof Settings.cosmeticsAnnounce | typeof Settings.smokeActivated
  label: string
  description: ReactNode
}) => {
  const master = useSettingEnabled(Settings.autoOptInNewFeatures)
  const { data: value, updateSetting } = useUpdateSetting<boolean | null>(settingKey)

  return (
    <div className='space-y-1'>
      <ControlledTierSwitch
        settingKey={settingKey}
        checked={value ?? master}
        onChange={(checked) => {
          updateSetting(checked)
        }}
        label={label}
      />
      <p className='ms-12 text-sm text-gray-400'>{description}</p>
    </div>
  )
}

const NewFeatureChatToggles = () => (
  <Card title='Chat alerts'>
    <div className='grid gap-5 @4xl:grid-cols-2'>
      <MasterFollowingToggle
        settingKey={Settings.cosmeticsAnnounce}
        label='Cosmetic set announcements'
        description='Posts your equipped cosmetic set in chat when you pick a hero.'
      />
      <MasterFollowingToggle
        settingKey={Settings.smokeActivated}
        label='Team smoke alerts'
        description='Posts in chat when your team uses Smoke of Deceit without you.'
      />
    </div>
  </Card>
)

export default NewFeatureChatToggles
