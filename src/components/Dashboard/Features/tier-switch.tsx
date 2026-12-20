import { Switch } from 'antd'
import { useId } from 'react'

import { useFeatureAccess } from '@/hooks/use-subscription'
import type { SettingKeys } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import type { ChatterSettingKeys } from '@/utils/subscription'

import { TierBadge } from './tier-badge'

interface TierSwitchProps {
  settingKey: SettingKeys | ChatterSettingKeys
  label?: React.ReactNode
  accessibleName?: string
  className?: string
  disabled?: boolean
  hideTierBadge?: boolean
}

interface ControlledProps extends TierSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
}

interface SwitchFieldProps extends ControlledProps {
  tierAccess: Pick<ReturnType<typeof useFeatureAccess>, 'hasAccess' | 'requiredTier'>
  saving?: boolean
}

const SwitchField = ({
  label,
  accessibleName,
  className,
  disabled = false,
  checked,
  onChange,
  hideTierBadge,
  tierAccess,
  saving = false,
}: SwitchFieldProps) => {
  const labelId = useId()
  const hasLabel = Boolean(label)
  return (
    <div className={`flex items-center gap-2 ${className ?? ''}`}>
      <div className='flex flex-nowrap items-center gap-2'>
        <Switch
          aria-label={accessibleName}
          aria-labelledby={hasLabel ? labelId : undefined}
          checked={checked}
          onChange={(next) => {
            onChange(next)
          }}
          disabled={disabled || !tierAccess.hasAccess || saving}
          loading={saving}
        />
        {hideTierBadge !== true && tierAccess.requiredTier === 'PRO' && (
          <TierBadge requiredTier={tierAccess.requiredTier} />
        )}
        {hasLabel && (
          <span id={labelId} className='flex-1'>
            {label}
          </span>
        )}
      </div>
    </div>
  )
}

// Controlled fields (including every chatter toggle) already share a settings
// reader and writer in the parent. Only the access check belongs to the field.
export const ControlledTierSwitch = (props: ControlledProps) => {
  const tierAccess = useFeatureAccess(props.settingKey)
  return <SwitchField {...props} tierAccess={tierAccess} />
}

export const TierSwitch = (props: TierSwitchProps) => {
  const { data, updateSetting, tierAccess, isSaving } = useUpdateSetting(props.settingKey)
  return (
    <SwitchField
      {...props}
      tierAccess={tierAccess}
      checked={data}
      onChange={updateSetting}
      saving={isSaving}
    />
  )
}
