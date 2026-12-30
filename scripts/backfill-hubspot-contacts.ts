#!/usr/bin/env -S pnpm dlx tsx

/**
 * One-time backfill: sync every Dotabod user with an email into HubSpot as a
 * CRM contact so contact coverage and subscription labels can be reconciled.
 *
 * Today contacts are only synced when a logged-in user loads a page with the
 * HubSpot chat widget (see src/app/api/hubspot/visitor-token/route.ts), so coverage
 * is partial. This walks all users and mirrors that same enrichment logic:
 * sets email, twitch_username, and dotabod_subscription via syncHubSpotContact.
 *
 * Idempotent: syncHubSpotContact PATCHes by email and creates on 404, so
 * re-running is safe. Errors per-contact are reported to Sentry and returned
 * to this script so its success and failure counters remain accurate.
 *
 * Usage:
 *   doppler run -- pnpm dlx tsx scripts/backfill-hubspot-contacts.ts [--limit N]
 */

import type { Prisma, User } from '@prisma/client'

import prisma from '@/lib/db'
import { subscriptionToValue, syncHubSpotContact } from '@/lib/hubspot'
import { getSubscription } from '@/lib/server/get-subscription'

const PAGE_SIZE = 1000
// Bound in-flight HubSpot requests to stay well under the private-app rate
// limit (~100-190 req/s) while keeping the run moving.
const CONCURRENCY = 8

const args = process.argv.slice(2)
let limit = Number.POSITIVE_INFINITY
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--limit' && args[i + 1]) {
    limit = Number(args[i + 1])
    i += 1
  }
}

const token = process.env.HUBSPOT_PRIVATE_APP_TOKEN
if (token === undefined || token === '') {
  console.error('HUBSPOT_PRIVATE_APP_TOKEN is not set')
  process.exit(2)
}

let synced = 0
let failed = 0

type Contact = Pick<User, 'id' | 'email' | 'displayName'>

const syncUser = async function syncUser(user: Contact) {
  if (user.email === null || user.email === '') {
    return
  }
  let subscription: string | undefined
  try {
    subscription = subscriptionToValue(await getSubscription(user.id))
  } catch {
    // Leave subscription undefined so a transient DB error never overwrites the
    // contact's real tier with "free" — mirrors enrichContact in visitor-token.ts.
  }
  try {
    const didSync = await syncHubSpotContact(token, {
      email: user.email,
      subscription,
      username: user.displayName ?? '',
    })
    if (didSync) {
      synced += 1
    } else {
      failed += 1
    }
  } catch {
    failed += 1
  }
  if ((synced + failed) % 500 === 0) {
    console.log(`  …processed ${synced + failed} (synced ${synced}, failed ${failed})`)
  }
}

// Run an array of users through syncUser with bounded concurrency.
const runPool = async function runPool(users: Contact[]) {
  const queue = users.values()
  const worker = async function worker(): Promise<void> {
    const next = queue.next()
    if (next.done === true) {
      return
    }
    await syncUser(next.value)
    await worker()
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
}

const syncPage = async function syncPage(processed: number, lastId: string): Promise<number> {
  if (processed >= limit || Number.isNaN(limit)) {
    return processed
  }
  const where: Prisma.UserWhereInput = { email: { not: null } }
  if (lastId !== '') {
    where.id = { gt: lastId }
  }
  const page = await prisma.user.findMany({
    orderBy: { id: 'asc' },
    select: { displayName: true, email: true, id: true },
    take: Math.min(PAGE_SIZE, limit - processed),
    where,
  })
  const last = page.at(-1)
  if (!last) {
    return processed
  }

  await runPool(page)
  const total = processed + page.length
  console.log(`Page done — ${total} users processed (synced ${synced}, failed ${failed})`)
  return await syncPage(total, last.id)
}

try {
  console.log('Backfilling HubSpot contacts from users with an email…')
  const processed = await syncPage(0, '')
  console.log(`✅ Done. Synced ${synced}, failed ${failed}, total processed ${processed}.`)
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
