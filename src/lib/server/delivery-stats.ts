import type { MessageStatus } from '@prisma/client'

export const deliveryStats = (
  counts: Partial<Record<MessageStatus, number>>,
  totalTargetUsers: number,
) => {
  const { CANCELLED: cancelled = 0, DELIVERED: delivered = 0, PENDING: pending = 0 } = counts
  const percent = (count: number) =>
    totalTargetUsers === 0 ? 0 : Math.round((count / totalTargetUsers) * 100)

  return {
    cancelled,
    cancelledPercent: percent(cancelled),
    delivered,
    deliveredPercent: percent(delivered),
    pending,
    pendingPercent: percent(pending),
    totalTargetUsers,
  }
}
