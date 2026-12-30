import type prisma from '@/lib/db'
import { reportError } from '@/lib/report-error'

export const logOpenNodePaymentFailure = (chargeId: string, error: Error) => {
  reportError('Failed to process OpenNode payment', error, { chargeId })
}

type ExistingOpenNodeCharge = Pick<
  NonNullable<Awaited<ReturnType<typeof prisma.openNodeCharge.findUnique>>>,
  'lastWebhookAt' | 'status'
>

export const getDuplicateOpenNodeWebhookAt = ({
  alreadyProcessedSuccessfully,
  existingCharge,
  status,
}: {
  alreadyProcessedSuccessfully: boolean
  existingCharge: ExistingOpenNodeCharge | null
  status: string
}) => {
  if (!existingCharge?.lastWebhookAt || existingCharge.status !== status) {
    return null
  }

  if (status !== 'paid' && status !== 'confirmed') {
    return existingCharge.lastWebhookAt
  }

  return alreadyProcessedSuccessfully ? existingCharge.lastWebhookAt : null
}
