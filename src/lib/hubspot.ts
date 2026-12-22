import { captureException } from '@sentry/nextjs'
import { z } from 'zod'

const CRM_BASE = 'https://api.hubapi.com/crm/v3'

interface ContactProperties {
  twitch_username: string
  dotabod_subscription?: string
}

interface PropertyOption {
  label: string
  value: string
  displayOrder: number
}

interface PropertyDef {
  name: string
  label: string
  type: 'string' | 'enumeration'
  fieldType: 'text' | 'select'
  options?: PropertyOption[]
}

const SUBSCRIPTION_OPTIONS: PropertyOption[] = [
  { displayOrder: 0, label: 'Free', value: 'free' },
  { displayOrder: 1, label: 'Pro', value: 'pro' },
  { displayOrder: 2, label: 'Pro · Trial', value: 'pro_trial' },
  { displayOrder: 3, label: 'Pro · Lifetime', value: 'pro_lifetime' },
  { displayOrder: 4, label: 'Pro · Past Due', value: 'pro_past_due' },
]

const CONTACT_PROPERTIES: PropertyDef[] = [
  { fieldType: 'text', label: 'Twitch Username', name: 'twitch_username', type: 'string' },
  {
    fieldType: 'select',
    label: 'Dotabod Subscription',
    name: 'dotabod_subscription',
    options: SUBSCRIPTION_OPTIONS,
    type: 'enumeration',
  },
]

export const subscriptionToValue = function subscriptionToValue(
  sub: { tier?: string | null; status?: string | null; transactionType?: string | null } | null,
): string {
  if (sub?.tier === undefined || sub.tier === null || sub.tier === '' || sub.tier === 'FREE') {
    return 'free'
  }
  if (sub.status === 'TRIALING') {
    return 'pro_trial'
  }
  if (sub.status === 'PAST_DUE') {
    return 'pro_past_due'
  }
  if (sub.status !== 'ACTIVE') {
    return 'free'
  }
  return sub.transactionType === 'LIFETIME' ? 'pro_lifetime' : 'pro'
}

// Memoized per server instance so we only attempt property creation once.
let propertiesEnsured: Promise<void> | null = null

const readBody = async function readBody(res: Response): Promise<string> {
  try {
    return await res.text()
  } catch {
    return ''
  }
}

const createProperty = async function createProperty(token: string, prop: PropertyDef) {
  const res = await fetch(`${CRM_BASE}/properties/contacts`, {
    body: JSON.stringify({ ...prop, groupName: 'contactinformation' }),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    method: 'POST',
  })
  // 409 means the property already exists, which is the expected steady state.
  if (!res.ok && res.status !== 409) {
    const detail = await readBody(res)
    throw new Error(
      `Failed to create HubSpot property ${prop.name}: ${res.status} ${res.statusText} ${detail}`,
    )
  }
}

const createContactProperties = async function createContactProperties(token: string) {
  try {
    await Promise.all(
      CONTACT_PROPERTIES.map(async (prop) => {
        await createProperty(token, prop)
      }),
    )
  } catch (error) {
    // A failed attempt should be retried by the next request.
    propertiesEnsured = null
    throw error
  }
}

// Best-effort: never throws, so it can't break the visitor-token response.
// `subscription` is optional: when omitted (e.g. the tier lookup failed) we leave
// the existing dotabod_subscription value untouched rather than overwriting it.
export const syncHubSpotContact = async function syncHubSpotContact(
  token: string,
  { email, username, subscription }: { email: string; username: string; subscription?: string },
): Promise<boolean> {
  try {
    propertiesEnsured ??= createContactProperties(token)
    await propertiesEnsured
    const properties: ContactProperties = {
      twitch_username: username,
    }
    if (subscription !== undefined && subscription !== '') {
      properties.dotabod_subscription = subscription
    }
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    // PATCH by email supports partial updates; batch/upsert with idProperty=email
    // does not and returns 409 for any existing contact.
    const patchUrl = `${CRM_BASE}/objects/contacts/${encodeURIComponent(email)}?idProperty=email`
    const patch = async () =>
      await fetch(patchUrl, {
        body: JSON.stringify({ properties }),
        headers,
        method: 'PATCH',
      })
    const patchRes = await patch()
    if (patchRes.ok) {
      return true
    }
    // Contact doesn't exist yet (visitor-identification didn't create one) — create it.
    if (patchRes.status === 404) {
      const createRes = await fetch(`${CRM_BASE}/objects/contacts`, {
        body: JSON.stringify({ properties: { email, ...properties } }),
        headers,
        method: 'POST',
      })
      if (createRes.ok) {
        return true
      }
      // 409 means the contact was created between our PATCH (404) and POST — either
      // visitor-identification finished provisioning it, or a concurrent request won
      // the race. Retry the PATCH so our property updates still apply.
      if (createRes.status === 409) {
        const retryRes = await patch()
        if (retryRes.ok) {
          return true
        }
        const retryDetail = await readBody(retryRes)
        throw new Error(
          `Failed to update HubSpot contact after create-409: ${retryRes.status} ${retryRes.statusText} ${retryDetail}`,
        )
      }
      const createDetail = await readBody(createRes)
      throw new Error(
        `Failed to create HubSpot contact: ${createRes.status} ${createRes.statusText} ${createDetail}`,
      )
    }
    const patchDetail = await readBody(patchRes)
    throw new Error(
      `Failed to update HubSpot contact: ${patchRes.status} ${patchRes.statusText} ${patchDetail}`,
    )
  } catch (error) {
    captureException(error instanceof Error ? error : new Error(String(error)))
    return false
  }
}

const contactResponse = z.object({ id: z.string().min(1) })

/**
 * Permanently erases a contact and its support history. Returns false when HubSpot could not
 * confirm it, so the caller can tell the user instead of claiming everything is gone.
 */
export const deleteHubSpotContact = async function deleteHubSpotContact(
  token: string,
  email: string,
): Promise<boolean> {
  try {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    // Erasing by an unknown email makes HubSpot block that address for good, so look it up first.
    const lookup = await fetch(
      `${CRM_BASE}/objects/contacts/${encodeURIComponent(email)}?idProperty=email`,
      { headers },
    )
    if (lookup.status === 404) {
      return true
    }
    if (!lookup.ok) {
      throw new Error(`HubSpot contact lookup before erasure failed: ${lookup.status}`)
    }
    const { id } = contactResponse.parse(await lookup.json())
    const erasure = await fetch(`${CRM_BASE}/objects/contacts/gdpr-delete`, {
      body: JSON.stringify({ objectId: id }),
      headers,
      method: 'POST',
    })
    if (!erasure.ok) {
      throw new Error(`HubSpot contact erasure failed: ${erasure.status}`)
    }
    return true
  } catch (error) {
    captureException(error instanceof Error ? error : new Error(String(error)))
    return false
  }
}
