import type { CookiePreferences } from './cookie-manager'

const dotabodDomain = '.dotabod.com'
const halfHour = '30 minutes'
const sixMonths = '6 months'
const localStorageExpiry = 'Until you clear it (local storage)'

export interface ListedCookie {
  name: string
  description: string
  domain: string
  expiry: string
}
interface CookieCategory {
  cookies: ListedCookie[]
  description: string
  title: string
}

// Keep this list in step with what the site sets. The Cookie Policy renders it.
export const cookieCategories: Record<keyof CookiePreferences, CookieCategory> = {
  analytics: {
    cookies: [
      {
        description: 'Google Analytics cookie that tells visitors apart',
        domain: dotabodDomain,
        expiry: '2 years',
        name: '_ga',
      },
      {
        description: 'Google Analytics cookie that keeps track of a visit',
        domain: dotabodDomain,
        expiry: '2 years',
        name: '_ga_*',
      },
      {
        description:
          'Links a Sentry recording of the page, with text and media hidden, to an error you ran into',
        domain: 'current',
        expiry: 'Session (session storage)',
        name: 'sentryReplaySession',
      },
    ],
    description:
      'Shows us which pages and features people use, and what happened on screen before an error. If you are signed in, this is linked to your account.',
    title: 'Analytics',
  },
  marketing: {
    cookies: [
      {
        description: 'HubSpot cookie that identifies a visitor',
        domain: dotabodDomain,
        expiry: sixMonths,
        name: 'hubspotutk',
      },
      {
        description: 'HubSpot cookie that records visits over time',
        domain: dotabodDomain,
        expiry: sixMonths,
        name: '__hstc',
      },
      {
        description: 'HubSpot cookie that keeps track of a visit',
        domain: dotabodDomain,
        expiry: halfHour,
        name: '__hssc',
      },
      {
        description: 'HubSpot cookie that detects a browser restart',
        domain: dotabodDomain,
        expiry: 'Session',
        name: '__hssrc',
      },
    ],
    description:
      'Lets HubSpot record the pages you visit and, if you are signed in, link them to your contact record.',
    title: 'Marketing',
  },
  necessary: {
    cookies: [
      {
        description: 'Remembers your cookie choices',
        domain: 'current',
        expiry: sixMonths,
        name: 'cookieConsent',
      },
      {
        description: 'Tells your other open Dotabod tabs that your cookie choices changed',
        domain: 'current',
        expiry: localStorageExpiry,
        name: 'cookieConsent:v1',
      },
      {
        description: 'Tells HubSpot to stop tracking after you turn marketing off',
        domain: dotabodDomain,
        expiry: sixMonths,
        name: '__hs_do_not_track',
      },
      {
        description: 'Keeps you signed in',
        domain: 'current',
        expiry: '3 days',
        name: '__Secure-next-auth.session-token',
      },
      {
        description: 'Protects sign-in forms from forged requests',
        domain: 'current',
        expiry: 'Session',
        name: '__Host-next-auth.csrf-token',
      },
      {
        description: 'Returns you to the right page after you sign in',
        domain: 'current',
        expiry: 'Session',
        name: '__Secure-next-auth.callback-url',
      },
      {
        description: 'Confirms that a Twitch sign-in started in your browser',
        domain: 'current',
        expiry: '15 minutes',
        name: '__Secure-next-auth.state',
      },
      {
        description: 'Remembers which announcement you closed',
        domain: 'current',
        expiry: localStorageExpiry,
        name: 'dotabod-banner-dismissed-slug',
      },
      {
        description: 'Limits how often the dashboard refreshes your Twitch details',
        domain: 'current',
        expiry: localStorageExpiry,
        name: 'lastSingleRunAPI',
      },
    ],
    description:
      'Needed to sign you in, keep the site secure and remember your choices. These are always on.',
    title: 'Necessary',
  },
  preferences: {
    cookies: [
      {
        description: 'Recognizes you in HubSpot support chat so you can see earlier messages',
        domain: dotabodDomain,
        expiry: sixMonths,
        name: 'messagesUtk',
      },
      {
        description: 'Remembers whether the chat window is open',
        domain: dotabodDomain,
        expiry: halfHour,
        name: 'hs-messages-is-open',
      },
      {
        description: 'Remembers that you closed the chat welcome message',
        domain: dotabodDomain,
        expiry: '1 day',
        name: 'hs-messages-hide-welcome-message',
      },
      {
        description: "Protects HubSpot's chat servers from bots",
        domain: 'HubSpot domains',
        expiry: halfHour,
        name: '__cf_bm',
      },
    ],
    description:
      'Loads HubSpot support chat on every page. If you leave this off, chat loads only when you open it, and sets these cookies then.',
    title: 'Functional',
  },
}

// The order visitors see them in.
export const categoryOrder = ['necessary', 'preferences', 'analytics', 'marketing'] as const
