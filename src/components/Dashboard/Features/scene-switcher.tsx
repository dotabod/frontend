import { Input, Tag } from 'antd'
import Image from 'next/image'

import { defaultSettings, Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { TierInput } from './tier-input'
import { TierSwitch } from './tier-switch'
import { useDebouncedSetting } from './use-debounced-setting'

const scenes = [
  {
    helpText: 'Whenever the minimap is first shown, switch to this scene',
    label: 'Minimap blocker',
    settingKey: Settings['obs-minimap'],
  },
  {
    helpText: 'As soon as picks are shown and heroes are able to be selected, switch to this scene',
    label: 'Picks blocker',
    settingKey: Settings['obs-picks'],
  },
  {
    helpText: 'Switch to this scene when you disconnect and leave a Dota game',
    label: 'Game disconnected',
    settingKey: Settings['obs-dc'],
  },
] as const

const SceneName = ({ settingKey, helpText, label }: (typeof scenes)[number]) => {
  const { data, loading, updateSetting } = useUpdateSetting<string>(settingKey)
  const [value, edit] = useDebouncedSetting(data, updateSetting)
  if (loading) {
    return <Input placeholder='Loading...' disabled />
  }
  return (
    <TierInput
      hideTierBadge
      settingKey={settingKey}
      label={label}
      placeholder={defaultSettings[settingKey]}
      value={value}
      maxLength={200}
      onChange={edit}
      helpText={helpText}
    />
  )
}

const SceneSwitcher = (): React.ReactNode => {
  const isEnabled = useSettingEnabled(Settings['obs-scene-switcher'])

  return (
    <Card title='OBS scene switcher' feature='obs-scene-switcher'>
      <div className='subtitle'>
        Switch OBS scenes automatically as the game state changes.
        <p className='mt-2 text-xs'>
          <Tag color='purple'>Note</Tag>Does not work with Streamlabs
        </p>
      </div>

      <div className='mb-4'>
        <TierSwitch
          label='Enable OBS scene switcher'
          hideTierBadge
          settingKey={Settings['obs-scene-switcher']}
        />
      </div>

      {isEnabled && (
        <ul className='ms-4 mb-2 list-decimal space-y-2 text-sm'>
          <li>
            Must put the dotabod browser source in the scenes you want to block hero picks or
            minimap in.
          </li>
          <li>
            Must set browser properties to <span className='italics'>Advanced access to OBS</span>
          </li>
          <li>Must create the following scenes (case sensitive)</li>
          <ul className='ms-4 list-none space-y-6'>
            {scenes.map((scene) => (
              <li key={scene.settingKey}>
                <SceneName {...scene} />
              </li>
            ))}
          </ul>
        </ul>
      )}

      <div className='flex flex-col items-center space-y-4'>
        <Image
          width={536}
          height={115}
          alt='scene switcher'
          src='/images/setup/scene-switcher.png'
        />
        <span>Example OBS scenes and sources</span>
      </div>
    </Card>
  )
}

export default SceneSwitcher
