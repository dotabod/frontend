import { AsyncLocalStorage } from 'node:async_hooks'

const cacheControl = 'Cache-Control'

interface PageScope {
  policy?: string
}

const storage = new AsyncLocalStorage<PageScope>()

/**
 * Lets every visitor share this response. App Router pages can't set headers, so the Worker reads
 * this once the page has rendered. Call it only when the page doesn't depend on who is asking.
 */
export const sharePage = (policy: `public, s-maxage=${string}`) => {
  const scope = storage.getStore()
  if (scope) {
    scope.policy = policy
  }
}

/** Runs one request and puts the policy its page chose on the response. */
export const withPagePolicy = async (render: () => Promise<Response>): Promise<Response> => {
  const scope: PageScope = {}
  const response = await storage.run(scope, render)
  const html = response.headers.get('content-type')?.startsWith('text/html') === true
  // A failed page keeps the framework's no-store, and so do the router's own requests.
  if (scope.policy === undefined || !html || ![200, 404].includes(response.status)) {
    return response
  }
  const shared = new Response(response.body, response)
  shared.headers.set(cacheControl, scope.policy)
  return shared
}
