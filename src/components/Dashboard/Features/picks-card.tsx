import { clsx } from 'clsx'
import Image from 'next/image'

import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { Card } from '@/ui/card'

import { TierSwitch } from './tier-switch'

const PicksCard = () => {
  const isEnabled = useSettingEnabled(Settings['picks-blocker'])

  return (
    <Card title='Picks' feature='picks-blocker'>
      <div className='mb-4 flex items-center space-x-2'>
        <TierSwitch
          hideTierBadge
          settingKey={Settings['picks-blocker']}
          label='Enable pick blocker'
        />
      </div>
      <div className={clsx('transition-opacity', !isEnabled && 'opacity-40')}>
        <p>
          Covers picks until heroes can no longer be banned, then reveals your hero while hiding
          your teammates. The overlay disappears in strategy phase.
        </p>
      </div>

      <div
        className={clsx(
          'mt-6 flex flex-col items-center space-y-12 transition-opacity',
          !isEnabled && 'opacity-40',
        )}
      >
        <div className='flex flex-col items-center space-y-4'>
          <Image
            className='rounded-xl border-2 border-transparent'
            alt='picks blocker'
            width={600}
            height={600}
            src='/images/overlay/picks/block-radiant-picks.png'
          />
          <span>Radiant picking phase</span>
        </div>
      </div>
    </Card>
  )
}

export default PicksCard
