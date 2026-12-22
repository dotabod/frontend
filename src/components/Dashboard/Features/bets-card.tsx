import { Button, Spin } from 'antd'
import { clsx } from 'clsx'
import Image from 'next/image'

import { useFeatureAccess } from '@/hooks/use-subscription'
import { defaultSettings, Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdate } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import type { PredictionSettings } from './prediction-editor'
import { PredictionForm } from './prediction-form'
import { TierSwitch } from './tier-switch'

type PredictionEntry = Record<'value', PredictionSettings>

// Keep this editor on its own existing GET/PATCH key. A failed switch update
// rolls back the entire /api/settings snapshot, including unrelated settings.
const predictionPath = `/api/settings/${Settings.betsInfo}`

export const PredictionSettingsForm = () => {
  const { hasAccess } = useFeatureAccess(Settings.betsInfo)
  const setting = useUpdate<PredictionEntry, PredictionEntry>({ path: predictionPath })
  const disabled = setting.loading || !hasAccess

  return (
    <Spin spinning={setting.loading} description='Loading'>
      {Boolean(setting.error) && setting.data === undefined ? (
        <div role='alert'>
          Couldn’t load prediction settings.{' '}
          <Button
            onClick={() => {
              void setting.mutate(predictionPath)
            }}
          >
            Retry loading
          </Button>
        </div>
      ) : (
        <PredictionForm
          settings={setting.data?.value ?? defaultSettings.betsInfo}
          disabled={disabled}
          save={async (value) => !disabled && (await setting.saveSetting({ value }))}
        />
      )}
    </Spin>
  )
}

const BetsCard = () => {
  const isEnabled = useSettingEnabled(Settings.bets)

  return (
    <Card title='Twitch predictions' feature='bets'>
      <div>Viewers use Twitch channel points to predict whether you win or lose.</div>
      <div className='mt-5 flex items-center space-x-2'>
        <TierSwitch
          hideTierBadge
          settingKey={Settings.bets}
          label='Start predictions automatically'
        />
      </div>

      <div className={clsx(!isEnabled && 'opacity-40', 'mt-5')}>
        <TierSwitch
          hideTierBadge
          settingKey={Settings.discardZeroBets}
          label='Refund predictions when one side has no bets'
        />
        <p className='mt-2 text-sm text-gray-400'>
          When resolving a prediction, if either outcome has no participants, cancel it and return
          all channel points to viewers. Off by default.
        </p>
      </div>

      <div className={clsx(!isEnabled && 'opacity-40', 'mt-6')}>
        <PredictionSettingsForm />
        <div className='flex flex-col items-center'>
          <Image
            alt='bets image'
            width={425}
            height={168}
            src='https://i.imgur.com/8ZsUxJR.png'
            className='bg-gray-500'
          />
        </div>
      </div>
    </Card>
  )
}

export default BetsCard
