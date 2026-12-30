import type { init } from '@sentry/nextjs'

type DataCollection = NonNullable<NonNullable<Parameters<typeof init>[0]>['dataCollection']>

// Header and query names that can identify someone. Sentry already strips credentials.
const identifying = {
  deny: ['forwarded', '-ip', 'remote-', 'via', '-user'],
}

// Sentry 11 collects user details, cookies, request bodies and query values unless told
// otherwise. Keep sending no more than version 10 did.
const dataCollection: DataCollection = {
  // Filtering by name would still send analytics IDs, such as _ga.
  cookies: false,
  databaseQueryData: false,
  frameContextLines: 7,
  genAI: { inputs: false, outputs: false },
  httpBodies: [],
  httpHeaders: { request: identifying, response: identifying },
  queues: false,
  // Matches any name containing the term, so a short one like `id` would blank `languageId` too.
  urlQueryParams: { deny: [...identifying.deny, 'email'] },
  userInfo: false,
}

export const sharedSentryOptions = {
  // A stack trace on captured messages would split them from their existing issues.
  attachStacktrace: false,
  dataCollection,
}
