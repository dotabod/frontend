import { createHmac } from 'node:crypto'
import { formatWithOptions } from 'node:util'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { POST } from '@/app/api/webhooks/opennode/route'
import { verifyOpenNodeWebhook } from '@/lib/opennode'
import { getDuplicateOpenNodeWebhookAt, logOpenNodePaymentFailure } from '@/lib/opennode-webhook'

import { apiRequest } from '../api-fixtures'

const apiKey = vi.hoisted(() => {
  const key = crypto.randomUUID()
  vi.stubEnv('OPENNODE_API_KEY', key)
  return key
})

describe(verifyOpenNodeWebhook, () => {
  it('verifies a partial notification using only the signed charge ID', async () => {
    const id = 'charge_test'
    const signature = createHmac('sha256', apiKey).update(id).digest('hex')
    const event = { hashed_order: signature, id }
    await expect(verifyOpenNodeWebhook(event)).resolves.toBeTruthy()
    await expect(verifyOpenNodeWebhook({ ...event, id: 'another_charge' })).resolves.toBeFalsy()
    await expect(verifyOpenNodeWebhook({ hashed_order: 'short', id })).resolves.toBeFalsy()
    await expect(verifyOpenNodeWebhook({ id })).resolves.toBeFalsy()
  })
})

describe('POST /api/webhooks/opennode', () => {
  it('rejects a form body, even with a valid signature', async () => {
    vi.spyOn(console, 'error').mockReturnValue()
    const id = 'charge_test'
    const signature = createHmac('sha256', apiKey).update(id).digest('hex')
    const body = new URLSearchParams({ hashed_order: signature, id })
    const response = await POST(apiRequest('/api/webhooks/opennode', { body, method: 'POST' }))
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toStrictEqual({ error: 'Invalid webhook body' })
  })
})

describe(logOpenNodePaymentFailure, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs a percent-bearing charge ID literally', () => {
    // This fails if chargeId is interpolated into console.error's format string.
    const error = new Error('payment database offline')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    logOpenNodePaymentFailure('%s', error)

    const [logArguments]: unknown[][] = consoleError.mock.calls
    expect(logArguments).toBeDefined()
    const output = formatWithOptions({}, ...logArguments)

    expect(output).toContain("chargeId: '%s'")
    expect(output).toContain('Error: payment database offline')
  })

  it('skips repeated confirmed events only after their payment succeeded', () => {
    const lastWebhookAt = new Date('2026-09-05T00:00:00.000Z')
    const existingCharge = { lastWebhookAt, status: 'confirmed' }

    expect(
      getDuplicateOpenNodeWebhookAt({
        alreadyProcessedSuccessfully: false,
        existingCharge,
        status: 'confirmed',
      }),
    ).toBeNull()
    expect(
      getDuplicateOpenNodeWebhookAt({
        alreadyProcessedSuccessfully: true,
        existingCharge,
        status: 'confirmed',
      }),
    ).toBe(lastWebhookAt)
  })
})
