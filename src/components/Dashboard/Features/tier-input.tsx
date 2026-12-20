import { Input } from 'antd'
import type { InputProps } from 'antd'

import { useFeatureAccess } from '@/hooks/use-subscription'
import type { SettingKeys } from '@/lib/default-settings'
import type { ChatterSettingKeys } from '@/utils/subscription'

import { TierBadge } from './tier-badge'

interface TierInputProps extends Omit<InputProps, 'onChange'> {
  settingKey: SettingKeys | ChatterSettingKeys
  label?: React.ReactNode
  className?: string
  onChange?: (value: string) => void
  helpText?: string
  hideTierBadge?: boolean
}

export const TierInput = ({
  settingKey,
  label,
  hideTierBadge,
  className,
  disabled: externalDisabled,
  value: externalValue,
  onChange: externalOnChange,
  helpText,
  ...inputProps
}: TierInputProps) => {
  // Both the queue form and the scene editor already own their input state.
  const tierAccess = useFeatureAccess(settingKey)
  const isDisabled = externalDisabled === true || !tierAccess.hasAccess
  const inputValue = externalValue?.toString() ?? ''
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    externalOnChange?.(event.target.value)
  }

  const inputId = `input-${settingKey}`

  return (
    <div className={`space-y-1 ${className ?? ''}`}>
      {Boolean(label) && (
        <label htmlFor={inputId} className='block text-sm'>
          {label}
          {!tierAccess.hasAccess && hideTierBadge !== true && (
            <span className='ms-2'>
              <TierBadge requiredTier={tierAccess.requiredTier} />
            </span>
          )}
        </label>
      )}
      <Input
        id={inputId}
        value={inputValue}
        onChange={handleChange}
        disabled={isDisabled}
        {...inputProps}
      />
      {Boolean(helpText) && <span className='block text-xs italic'>{helpText}</span>}
    </div>
  )
}
