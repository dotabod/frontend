import { parseArgs } from 'node:util'

import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

import { connectPage } from './chromium-page.mjs'
import { fixtureAccount, requireLocal, sessionCookie } from './signed-in-session.mjs'

// Usage: node sign-in-fixture.mjs [--username maxid1337] [--base-url <origin>] [--cdp-url <origin>]
// Signs a seeded user in to a local site without Twitch, and proves the site accepts the session.
// With --cdp-url it signs that Chrome in. Without it, it prints a Cookie header for curl.
// Needs the DATABASE_URL and NEXTAUTH_SECRET the site runs with. Local addresses only.
const { values } = parseArgs({
  options: {
    'base-url': { default: process.env.WORKER ?? 'http://127.0.0.1:8787', type: 'string' },
    'cdp-url': { type: 'string' },
    username: { default: 'maxid1337', type: 'string' },
  },
})
const site = new URL(requireLocal(values['base-url'], '--base-url')).origin
const connectionString = requireLocal(process.env.DATABASE_URL, 'DATABASE_URL')
const secret = process.env.NEXTAUTH_SECRET
if (!secret) {
  throw new Error('NEXTAUTH_SECRET is required')
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
const signIn = async () => {
  try {
    const user = await prisma.user.findFirst({ where: { name: values.username } })
    if (!user) {
      throw new Error(`No user called ${values.username}. Run seed-profile-fixture.mjs first`)
    }
    // An existing account may come from a real local sign-in, so it stays as it is.
    const account = await prisma.account.upsert({
      create: fixtureAccount(user.id),
      update: {},
      where: { userId: user.id },
    })
    return await sessionCookie({ account, secret, user })
  } finally {
    await prisma.$disconnect()
  }
}

const cookie = await signIn()
const header = `${cookie.name}=${cookie.value}`
const response = await fetch(`${site}/api/check-requires-refresh`, { headers: { cookie: header } })
const answer = await response.text()
if (response.status !== 200 || answer !== 'false') {
  throw new Error(
    `The site would sign ${values.username} out again (${response.status} ${answer}). ` +
      'Does it use this DATABASE_URL and NEXTAUTH_SECRET?',
  )
}

if (values['cdp-url'] === undefined) {
  console.log(`Cookie: ${header}`)
} else {
  const { send, socket } = await connectPage(requireLocal(values['cdp-url'], '--cdp-url'))
  const { success } = await send('Network.setCookie', { ...cookie, httpOnly: true, url: site })
  socket.close()
  if (!success) {
    throw new Error('Chrome refused the session cookie')
  }
  console.log(`Chrome is signed in to ${site} as ${values.username}`)
}
