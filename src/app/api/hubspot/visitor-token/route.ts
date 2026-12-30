import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { runBackgroundTask } from '@/lib/background-task'
import { subscriptionToValue, syncHubSpotContact } from '@/lib/hubspot'
import { getSubscription } from '@/lib/server/get-subscription'

const HUBSPOT_VISITOR_TOKEN_URL =
  'https://api.hubapi.com/visitor-identification/2026-03/tokens/create'

// HubSpot's message can quote the visitor's email, so only its error category is reported.
const readErrorCategory = async (response: Response): Promise<string> => {
  try {
    return z.object({ category: z.string() }).parse(await response.json()).category
  } catch {
    return 'no category'
  }
}

// Best-effort, fire-and-forget: enrich the HubSpot contact without blocking the
// Token response that gates the chat widget load.
const enrichContact = async function enrichContact(
  token: string,
  userId: string,
  email: string,
  username: string,
) {
  let subscription: string | undefined
  try {
    subscription = subscriptionToValue(await getSubscription(userId))
  } catch (error) {
    // Leave subscription undefined so a transient DB error never overwrites the
    // Contact's real tier with "free".
    captureException(error instanceof Error ? error : new Error(String(error)))
  }
  try {
    await syncHubSpotContact(token, { email, subscription, username })
  } catch (error: unknown) {
    captureException(error instanceof Error ? error : new Error(String(error)))
  }
}

// oxlint-disable-next-line react-doctor/nextjs-no-side-effect-in-get-handler -- HubSpot issues the chat token through a POST. Repeating the request is harmless.
export const GET = async (request: NextRequest): Promise<Response> => {
  const session = await getServerSession(request)
  const email = session?.user?.email

  // Anonymous visitors have no identity to verify; the widget loads unidentified.
  if (!session?.user || email === undefined || email === null || email === '') {
    return new Response(null, { status: 204 })
  }

  const token = process.env.HUBSPOT_PRIVATE_APP_TOKEN
  if (token === undefined || token === '') {
    captureException(new Error('HUBSPOT_PRIVATE_APP_TOKEN is not set'))
    return Response.json({ message: 'HubSpot is not configured' }, { status: 500 })
  }

  const [firstName, ...rest] = (session.user.name ?? '').trim().split(' ')
  const lastName = rest.join(' ')

  let visitorToken: string
  try {
    const response = await fetch(HUBSPOT_VISITOR_TOKEN_URL, {
      body: JSON.stringify({
        email,
        firstName: firstName || undefined,
        lastName: lastName || undefined,
      }),
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })

    if (!response.ok) {
      throw new Error(
        `HubSpot visitor token request failed: ${response.status} ${await readErrorCategory(response)}`,
      )
    }

    const data = z.object({ token: z.string().min(1) }).safeParse(await response.json())
    if (!data.success) {
      throw new Error('HubSpot visitor token response missing token')
    }
    visitorToken = data.data.token
  } catch (error: unknown) {
    captureException(error instanceof Error ? error : new Error(String(error)))
    return Response.json({ message: 'Failed to create visitor token' }, { status: 500 })
  }

  // Skip enrichment while impersonating: the session id is the admin's but the
  // Email/name are the impersonated user's, so writing would corrupt their contact.
  if (!session.user.isImpersonating) {
    await runBackgroundTask(enrichContact(token, session.user.id, email, session.user.name ?? ''))
  }

  return Response.json({ email, token: visitorToken })
}
