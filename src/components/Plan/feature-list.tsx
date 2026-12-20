import { clsx } from 'clsx'
import { Check, ChevronDown } from 'lucide-react'
import { isValidElement } from 'react'
import type { ReactElement } from 'react'

interface FeatureListProps {
  features: (string | ReactElement)[]
  featured: boolean
}

export const FeatureList = ({ features, featured }: FeatureListProps) => (
  <ul className='m-0! list-none space-y-2.5 p-0! text-sm leading-5 text-gray-300'>
    {features.map((feature) => (
      <li key={isValidElement(feature) ? feature.key : feature} className='flex gap-2.5'>
        <Check
          aria-hidden
          className={clsx('mt-0.5 size-4 shrink-0', featured ? 'text-purple-300' : 'text-gray-400')}
        />
        <span>{feature}</span>
      </li>
    ))}
  </ul>
)

export const PlanFeatures = ({ features, featured }: FeatureListProps) => {
  const title = featured ? 'Pro features' : 'Free features'
  return (
    <details className='group mt-5 border-t border-white/10' open={!featured}>
      <summary className='flex! min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-sm pt-2 text-sm font-medium text-gray-200 hover:text-purple-200 focus-visible:outline-purple-200 [&::-webkit-details-marker]:hidden'>
        {title}
        <ChevronDown aria-hidden size={16} className='text-gray-400 group-open:rotate-180' />
      </summary>
      <div className='pt-2'>
        <FeatureList features={features} featured={featured} />
      </div>
    </details>
  )
}
