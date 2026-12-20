import { ChoiceGroup } from '@/components/Plan/choice-group'
import { calculateSavings } from '@/utils/subscription'
import type { PricePeriod } from '@/utils/subscription'

interface PeriodToggleProps {
  activePeriod: PricePeriod
  onChange: (period: PricePeriod) => void
  price: Record<PricePeriod, string>
  disabled: boolean
}

export const PeriodToggle = ({ activePeriod, onChange, price, disabled }: PeriodToggleProps) => {
  const savings = calculateSavings(price.monthly, price.annual)
  return (
    <ChoiceGroup<PricePeriod>
      legend='Billing period'
      hint={Number.isFinite(savings) && savings > 0 ? `Save ${savings}% annually` : undefined}
      options={[
        { detail: price.monthly, label: 'Monthly', value: 'monthly' },
        { detail: price.annual, label: 'Annual', value: 'annual' },
        { detail: price.lifetime, label: 'Lifetime', value: 'lifetime' },
      ]}
      value={activePeriod}
      onChange={onChange}
      disabled={disabled}
    />
  )
}
