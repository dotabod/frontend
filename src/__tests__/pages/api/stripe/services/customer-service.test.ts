import type Stripe from 'stripe'
import { describe, expect, it, vi } from 'vitest'

import { createNodePrismaClient } from '@/lib/db'
import { stripe } from '@/lib/stripe-server'
import { CustomerService } from '@/lib/stripe/services/customer-service'

describe('CustomerService.ensureCustomer', () => {
  it('creates a Stripe customer when user email is missing', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy')
    const tx = createNodePrismaClient()
    vi.spyOn(tx.subscription, 'findFirst').mockResolvedValue(null)
    vi.spyOn(tx.subscription, 'updateMany').mockResolvedValue({ count: 0 })

    const customers: {
      create: (params: Stripe.CustomerCreateParams) => Promise<Pick<Stripe.Customer, 'id'>>
    } = stripe.customers
    const list = vi.spyOn(stripe.customers, 'list').mockRejectedValue(new Error('Email is absent'))
    const create = vi.spyOn(customers, 'create').mockResolvedValue({ id: 'cus_no_email' })
    const service = new CustomerService(tx)

    const customerId = await service.ensureCustomer({
      email: null,
      id: 'user-1',
      name: 'No Email User',
    })

    expect(customerId).toBe('cus_no_email')
    expect(list).not.toHaveBeenCalled()
    expect(create.mock.calls[0][0].email).toBeUndefined()
    expect(create.mock.calls[0][0]).toMatchObject({
      metadata: {
        email: '',
        image: '',
        locale: '',
        name: 'No Email User',
        userId: 'user-1',
      },
    })
  })
})
