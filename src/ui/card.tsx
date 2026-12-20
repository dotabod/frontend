import { clsx } from 'clsx'

import { LockedFeatureOverlay } from '@/components/Dashboard/Features/locked-feature-overlay'
import { TierBadge } from '@/components/Dashboard/Features/tier-badge'
import { useFeatureAccess } from '@/hooks/use-subscription'
import type { FeatureTier, GenericFeature } from '@/utils/subscription'

interface CardProps {
  title?: React.ReactNode
  feature?: FeatureTier | GenericFeature
  className?: string
  children?: React.ReactNode
}
interface FeatureWrapperProps extends React.HTMLAttributes<HTMLDivElement> {
  feature?: FeatureTier | GenericFeature
}

export const FeatureWrapper = ({ feature, children, className, ...props }: FeatureWrapperProps) => {
  const { hasAccess, requiredTier } = useFeatureAccess(feature)

  return (
    <div
      tabIndex={hasAccess ? undefined : 0}
      className={clsx('relative', !hasAccess && 'group/feature', className)}
      {...props}
    >
      {!hasAccess && requiredTier && (
        <div className='pointer-events-none absolute end-2 top-2 z-10 group-focus-within/feature:invisible group-hover/feature:invisible'>
          <TierBadge tooltip={false} requiredTier={requiredTier} />
        </div>
      )}
      {children}
      {!hasAccess && (
        <div className='invisible absolute inset-0 opacity-0 transition-[opacity,visibility] duration-200 group-focus-within/feature:visible group-focus-within/feature:opacity-100 group-hover/feature:visible group-hover/feature:opacity-100 motion-reduce:transition-none'>
          <LockedFeatureOverlay requiredTier={requiredTier} />
        </div>
      )}
    </div>
  )
}

export const Card = ({ className, feature, title, children, ...props }: CardProps) => (
  <FeatureWrapper
    feature={feature}
    className={clsx(
      'dotabod-card duration-200',
      'min-w-0 rounded-lg border border-transparent bg-gray-900 p-5 text-sm text-gray-300 shadow-lg transition-[border-color,box-shadow] hover:border-gray-600 hover:shadow-gray-500/10',
      className,
    )}
    {...props}
  >
    {Boolean(title) && (
      <div className='title'>
        <h3>{title}</h3>
      </div>
    )}
    {children}
  </FeatureWrapper>
)

Card.Footer = function Footer({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx('block text-sm font-medium sm:rounded-b-lg', className)} {...props}>
      <div className='grid w-full border-t border-solid border-gray-700 pt-4' />
      {children}
    </div>
  )
}
