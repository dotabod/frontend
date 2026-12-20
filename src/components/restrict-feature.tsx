import { Fragment } from 'react'
import type { ReactNode } from 'react'

import { useFeatureAccess } from '@/hooks/use-subscription'
import type { FeatureTier, GenericFeature } from '@/utils/subscription'

export const RestrictFeature = ({
  feature,
  children,
}: {
  feature: FeatureTier | GenericFeature
  children: ReactNode
}) => {
  const { hasAccess } = useFeatureAccess(feature)
  if (!hasAccess) {
    return null
  }
  return <Fragment key={feature}>{children}</Fragment>
}
