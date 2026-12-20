import type { PricePeriod } from '@/utils/subscription'

const units = { annual: '/ year', lifetime: 'one-time', monthly: '/ month' }

export const PriceDisplay = ({ price, period }: { price: string; period?: PricePeriod }) => (
  <div className='flex flex-wrap items-baseline gap-x-1.5'>
    <span className='text-3xl font-semibold tracking-tight text-white tabular-nums sm:text-4xl'>
      {price}
    </span>
    <span className='text-sm text-gray-300'>{period ? units[period] : 'No card needed'}</span>
  </div>
)
