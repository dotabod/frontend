import { Slider } from 'antd'
import type { SliderSingleProps } from 'antd'

import { useFeatureAccess } from '@/hooks/use-subscription'
import type { SettingKeys } from '@/lib/default-settings'
import type { ChatterSettingKeys } from '@/utils/subscription'

import { TierBadge } from './tier-badge'

interface TierSliderProps extends Omit<SliderSingleProps, 'onChange'> {
  settingKey: SettingKeys | ChatterSettingKeys
  label?: React.ReactNode
  className?: string
  value: number
  onChange: (value: number) => void
  helpText?: string
  hideTierBadge?: boolean
}

export const TierSlider = ({
  settingKey,
  label,
  className,
  hideTierBadge,
  disabled: externalDisabled,
  value,
  onChange,
  helpText,
  ...sliderProps
}: TierSliderProps) => {
  const tierAccess = useFeatureAccess(settingKey)
  const isDisabled = externalDisabled === true || !tierAccess.hasAccess

  const sliderId = `slider-${settingKey}`

  return (
    <div className={`space-y-1 ${className ?? ''}`}>
      <div className='flex items-center'>
        {Boolean(label) && (
          <>
            <label htmlFor={sliderId} className='block text-sm'>
              {label}
            </label>
            {!tierAccess.hasAccess && hideTierBadge !== true && (
              <span className='ms-2'>
                <TierBadge requiredTier={tierAccess.requiredTier} />
              </span>
            )}
          </>
        )}
        {/* Replaces the slider's tooltip, which measured the page on every step of a drag. */}
        <span className='ms-auto text-sm tabular-nums'>{value}</span>
      </div>
      <div className='py-2'>
        <Slider
          id={sliderId}
          value={value}
          onChange={onChange}
          disabled={isDisabled}
          tooltip={{ open: false }}
          {...sliderProps}
        />
      </div>
      {Boolean(helpText) && <span className='block text-xs italic'>{helpText}</span>}
    </div>
  )
}
