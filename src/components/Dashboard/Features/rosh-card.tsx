import { clsx } from 'clsx'
import Image from 'next/image'

import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { Card } from '@/ui/card'

import { TierSwitch } from './tier-switch'

const RoshCard = () => {
  const hasAegis = useSettingEnabled(Settings.aegis)
  const hasRosh = useSettingEnabled(Settings.rosh)

  return (
    <Card title='Roshan timers' feature='rosh'>
      <div className='py-4'>
        <div className='flex flex-col items-start space-y-2 md:space-y-3'>
          <div className='flex items-center'>
            <TierSwitch hideTierBadge settingKey={Settings.rosh} label='Roshan timer' />
          </div>
          <div className='flex items-center'>
            <TierSwitch hideTierBadge settingKey={Settings.aegis} label='Aegis timer' />
          </div>
          <div className='flex items-center'>
            <TierSwitch
              hideTierBadge
              settingKey={Settings['minimap-xl']}
              label='Use extra large minimap'
            />
          </div>
        </div>
      </div>

      <div className='space-y-2 text-sm text-gray-300'>
        <p>
          The Aegis timer always runs for 5 minutes because Dota does not report its holder dying.
        </p>
        <p>
          The Roshan timer is red for the 8-minute minimum respawn, then yellow for the remaining
          3-minute window.
        </p>
      </div>
      <div className='my-2 flex items-center justify-center space-x-4'>
        <div className='flex flex-col items-center space-y-4'>
          <Image
            alt='aegis timer'
            width={372}
            height={141}
            src='/images/dashboard/just-aegis-timer.webp'
            className={clsx('inline rounded-sm transition-opacity', !hasAegis && 'opacity-40')}
          />
          <span>Aegis timer</span>
        </div>
        <div className='flex flex-col items-center space-y-4'>
          <Image
            alt='rosh timer'
            width={336}
            height={249}
            src='/images/dashboard/rosh-timer.webp'
            className={clsx('inline rounded-sm transition-opacity', !hasRosh && 'opacity-40')}
          />
          <span>Roshan timer</span>
        </div>
      </div>
    </Card>
  )
}

export default RoshCard
