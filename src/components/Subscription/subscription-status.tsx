import { useBillingSummary } from './use-billing-summary'

export const SubscriptionStatus = () => {
  const { summary } = useBillingSummary()
  if (summary === null) {
    return null
  }
  const detail = summary.creditMessage ?? `${summary.nextStepLabel}: ${summary.nextStepValue}`
  return (
    <div className='flex flex-col gap-4'>
      <div className='text-base font-medium text-gray-300'>
        {summary.headline}. {detail}
      </div>
    </div>
  )
}
