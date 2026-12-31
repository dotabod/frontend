import { describe, expect, it } from 'vitest'

import { showsBeforeScripts } from '../shows-before-scripts'

describe(showsBeforeScripts, () => {
  it.each([
    '/streamers',
    '/maxid1337',
    '/maxid1337/matches',
    '/maxid1337/set/2',
    '/blog',
    '/blog/chat-outage-september-2026',
    '/login',
    '/privacy-policy',
    // Profiles whose names only start like a page that waits.
    '/gifted',
    '/dashboard_guy',
    '/overlay_fan/matches',
  ])('shows %s as soon as its HTML arrives', (pathname) => {
    expect(showsBeforeScripts(pathname)).toBeTruthy()
  })

  it.each([
    '/contact',
    '/cookies',
    '/gift',
    '/gift-success',
    '/maxid1337/gift',
    '/maintenance',
    '/verify',
    '/dashboard',
    '/dashboard/commands',
    '/overlay',
    '/overlay/user-id/widget',
  ])('keeps %s hidden until React takes over', (pathname) => {
    expect(showsBeforeScripts(pathname)).toBeFalsy()
  })
})
