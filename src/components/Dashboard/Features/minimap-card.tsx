import { clsx } from 'clsx'
import Image from 'next/image'

import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { TierBadge } from './tier-badge'
import { TierSlider } from './tier-slider'
import { TierSwitch } from './tier-switch'
import { useDebouncedSetting } from './use-debounced-setting'

const switches = [
  {
    label: 'Enable minimap blocker',
    settingKey: Settings['minimap-blocker'],
  },
  {
    label: 'Simple minimap background',
    settingKey: Settings['minimap-simple'],
  },
  {
    label: 'Extra large minimap',
    settingKey: Settings['minimap-xl'],
  },
  {
    label: 'Right side minimap',
    settingKey: Settings.minimapRight,
  },
  {
    label: 'Battlepass hud',
    settingKey: Settings.battlepass,
  },
]

const getOpacityDescription = (localOpacity: number) => {
  if (localOpacity >= 0.95) {
    return 'Minimap hidden'
  }
  if (localOpacity >= 0.8) {
    return 'Most minimap details hidden'
  }
  if (localOpacity >= 0.7) {
    return 'Hero positions visible; wards hidden'
  }
  if (localOpacity >= 0.5) {
    return 'Some minimap details visible; wards hidden'
  }
  return 'Most of the minimap visible'
}

const MinimapPreview = () => {
  const isEnabled = useSettingEnabled(Settings['minimap-blocker'])
  const minimapSimple = useSettingEnabled(Settings['minimap-simple'])
  const minimapXl = useSettingEnabled(Settings['minimap-xl'])
  const { data: opacity, updateSetting } = useUpdateSetting<number>(Settings['minimap-opacity'])
  const [localOpacity, handleOpacityChange] = useDebouncedSetting(opacity, updateSetting)
  return (
    <>
      <div className='mb-6'>
        <TierSlider
          settingKey={Settings['minimap-opacity']}
          min={0}
          max={1}
          step={0.05}
          label={<span className='flex items-center gap-2'>Blocker intensity</span>}
          value={localOpacity}
          onChange={handleOpacityChange}
          helpText={getOpacityDescription(localOpacity)}
        />
      </div>

      <div
        className={clsx(
          'flex w-full items-center justify-center space-x-4 transition-opacity',
          !isEnabled && 'opacity-40',
        )}
      >
        <div className='flex flex-col items-center space-y-4'>
          <Image
            className={clsx(
              !minimapSimple && 'border-2 border-blue-600',
              minimapSimple && 'opacity-60',
              'rounded-xl border-2 border-transparent transition-colors',
            )}
            style={{ opacity: localOpacity }}
            alt='minimap blocker'
            width={minimapXl ? 280 : 240}
            height={minimapXl ? 280 : 240}
            src={`/images/overlay/minimap/741-Complex-${
              minimapXl ? 'X' : ''
            }Large-AntiStreamSnipeMap.png`}
          />
          <span>Complex minimap</span>
        </div>

        <div className='flex flex-col items-center space-y-4'>
          <Image
            className={clsx(
              minimapSimple && 'border border-2 border-blue-600',
              !minimapSimple && 'opacity-60',
              'rounded-xl border-2 border-transparent transition-colors',
            )}
            style={{ opacity: localOpacity }}
            alt='minimap blocker'
            width={minimapXl ? 280 : 240}
            height={minimapXl ? 280 : 240}
            src={`/images/overlay/minimap/741-Simple-${
              minimapXl ? 'X' : ''
            }Large-AntiStreamSnipeMap.png`}
          />
          <div className='flex items-center space-x-2'>
            <TierBadge feature='minimap-simple' />
            <span>Simple minimap</span>
          </div>
        </div>
      </div>
    </>
  )
}

const MinimapCard = () => (
  <Card>
    <div className='title'>
      <h3>Minimap</h3>
    </div>
    <div className='subtitle'>
      Places a semi-transparent blocker over the minimap to hide wards from stream snipers.
    </div>
    <div className='pt-4 pb-12'>
      <div className='flex flex-col items-start space-y-2 md:space-y-3'>
        {switches.map((props) => (
          <TierSwitch key={props.settingKey} {...props} />
        ))}
      </div>
    </div>
    <MinimapPreview />
  </Card>
)

export default MinimapCard
