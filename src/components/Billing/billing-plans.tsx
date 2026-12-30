'use client'

import { useSession } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { useSubscriptionContext } from '@/contexts/subscription-context'
import { trackCheckout } from '@/lib/track-checkout'
import { gracePeriodPrettyDate } from '@/utils/subscription'

import Plan from '../Plan/plan'
import { plans } from '../Plan/plans'
import { SubscriptionStatus } from '../Subscription/subscription-status'

// The homepage has its plans far below the fold, so loading the page doesn't count as a view.
const usePricingView = (page: string) => {
  const plansRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = plansRef.current
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect()
        trackCheckout('view_pricing', { page })
      }
    })
    if (element !== null) {
      observer.observe(element)
    }
    return () => {
      observer.disconnect()
    }
  }, [page])
  return plansRef
}

interface BillingPlansProps {
  showTitle?: boolean
  /**
   * Restores a choice after Twitch sign-in. Pass `useSearchParams()`, not the server's copy, which
   * would still hold a callback that was already used. Leave it out on static pages.
   */
  searchParams?: URLSearchParams
}

export const BillingPlans = ({ showTitle = true, searchParams }: BillingPlansProps) => {
  const { data: session } = useSession()
  const { inGracePeriod, hasActivePlan } = useSubscriptionContext()
  const plansRef = usePricingView(usePathname() === '/' ? 'homepage' : 'billing')
  if (session?.user.isImpersonating === true) {
    return null
  }
  const [free, pro] = plans

  return (
    <div ref={plansRef}>
      {showTitle && (
        <div className='mx-auto mb-8 max-w-3xl text-center'>
          <h2
            id='pricing-title'
            className='mb-0! text-3xl leading-tight font-semibold! tracking-[-0.04em] text-balance text-gray-100 sm:text-4xl'
          >
            Choose your Dotabod plan
          </h2>
          {inGracePeriod && !hasActivePlan && (
            <p className='mt-4! mb-0! text-base text-amber-300'>
              You have free access to every Pro feature until {gracePeriodPrettyDate}.
            </p>
          )}
          {hasActivePlan && (
            <div className='mt-4 text-base text-purple-300'>
              <SubscriptionStatus />
            </div>
          )}
          {!inGracePeriod && !hasActivePlan && (
            <p className='mt-3! mb-0! text-base text-pretty text-gray-300'>
              Start free or get Pro for a month, a year or a lifetime.
            </p>
          )}
        </div>
      )}
      <div className='mx-auto grid max-w-2xl grid-cols-1 items-start gap-6 lg:max-w-5xl lg:grid-cols-[1.25fr_1fr] lg:gap-8'>
        <Plan {...pro} searchParams={searchParams} />
        <Plan {...free} searchParams={searchParams} />
      </div>
    </div>
  )
}
