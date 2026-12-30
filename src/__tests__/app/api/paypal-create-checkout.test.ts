import type { Prisma, Subscription } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import prisma from '@/lib/db'

import { apiRequest } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const checkout = await import('@/lib/paypal-checkout')
const { POST } = await import('@/app/api/paypal/create-checkout/route')

type StoredPlan = Pick<
  Subscription,
  'cancelAtPeriodEnd' | 'currentPeriodEnd' | 'status' | 'stripeSubscriptionId'
>
const plans: { findMany: (args: Prisma.SubscriptionFindManyArgs) => Promise<StoredPlan[]> } =
  prisma.subscription
const findPlans = vi.spyOn(plans, 'findMany')
const createApproval = vi.spyOn(checkout, 'createPaypalApproval')

const paidUntil = new Date('2099-01-01T00:00:00.000Z')
const canceled: StoredPlan = {
  cancelAtPeriodEnd: true,
  currentPeriodEnd: paidUntil,
  status: 'ACTIVE',
  stripeSubscriptionId: 'paypal_I-1',
}

const start = async (period: string) => {
  const request = apiRequest('/api/paypal/create-checkout', { body: { period }, method: 'POST' })
  const response = await POST(request)
  return response.status
}

describe('POST /api/paypal/create-checkout', () => {
  beforeEach(() => {
    getServerSession.mockResolvedValue(apiSession())
    createApproval.mockResolvedValue('https://www.paypal.com/approve')
  })

  it.each(['monthly', 'annual'])(
    'does not start a %s plan while paid time is left',
    async (period) => {
      findPlans.mockResolvedValue([canceled])

      await expect(start(period)).resolves.toBe(409)
      expect(createApproval).not.toHaveBeenCalled()
    },
  )

  it.each([
    { period: 'lifetime', plan: canceled },
    { period: 'monthly', plan: { ...canceled, currentPeriodEnd: new Date('2020-01-01') } },
    { period: 'monthly', plan: { ...canceled, status: 'CANCELED' as const } },
  ])('allows a $period purchase otherwise', async ({ period, plan }) => {
    findPlans.mockResolvedValue([plan])

    await expect(start(period)).resolves.toBe(200)
  })
})
