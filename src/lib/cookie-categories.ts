import type { CookiePreferences } from './cookie-manager'

// Define cookie categories and their descriptions
const dotabodDomain = '.dotabod.com'
interface ListedCookie {
  name: string
  description: string
  domain: string
  expiry: string
  pattern?: boolean
  type: string
}
interface CookieCategory {
  cookies: ListedCookie[]
  description: string
  title: string
}
export const cookieCategories: Record<keyof CookiePreferences, CookieCategory> = {
  analytics: {
    cookies: [
      {
        description: 'Google Analytics cookie used to distinguish users',
        domain: dotabodDomain,
        expiry: '2 years',
        name: '_ga',
        type: 'analytics',
      },
      {
        description: 'Google Analytics cookie used to persist session state',
        domain: dotabodDomain,
        expiry: '2 years',
        name: '_ga_*',
        pattern: true,
        type: 'analytics',
      },
    ],
    description:
      'These cookies help us understand how visitors interact with our website by collecting and reporting information anonymously.',
    title: 'Analytics',
  },
  marketing: {
    cookies: [
      {
        description: 'HubSpot cookie used to track visitors across HubSpot sites',
        domain: dotabodDomain,
        expiry: '13 months',
        name: 'hubspotutk',
        type: 'marketing',
      },
      {
        description: 'HubSpot cookie for session tracking',
        domain: dotabodDomain,
        expiry: '30 minutes',
        name: '__hssc',
        type: 'marketing',
      },
      {
        description: 'HubSpot cookie to determine if the user has restarted their browser',
        domain: dotabodDomain,
        expiry: 'Session',
        name: '__hssrc',
        type: 'marketing',
      },
      {
        description: 'HubSpot main cookie for tracking visitors',
        domain: dotabodDomain,
        expiry: '13 months',
        name: '__hstc',
        type: 'marketing',
      },
    ],
    description:
      'These cookies are used to track visitors across websites to display relevant advertisements.',
    title: 'Marketing',
  },
  necessary: {
    cookies: [
      {
        description: 'Stores your cookie consent preferences',
        domain: 'current',
        expiry: '1 year',
        name: 'cookieConsent',
        type: 'necessary',
      },
      {
        description: 'Authentication session token',
        domain: 'current',
        expiry: 'Session',
        name: 'next-auth.session-token',
        type: 'necessary',
      },
    ],
    description:
      'These cookies are required for the website to function properly and cannot be disabled.',
    title: 'Necessary',
  },
  preferences: {
    cookies: [
      {
        description: 'Stores your theme preference (light/dark)',
        domain: 'current',
        expiry: '1 year',
        name: 'theme',
        type: 'preferences',
      },
    ],
    description: 'These cookies enable personalized features and functionality on our website.',
    title: 'Preferences',
  },
}
