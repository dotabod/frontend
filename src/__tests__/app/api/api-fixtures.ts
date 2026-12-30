import { NextRequest } from 'next/server'

interface ApiRequestInit {
  body?: BodyInit | object
  cookies?: Record<string, string>
  headers?: Record<string, string>
  method?: string
}

/** Objects are sent as JSON. Strings are sent as they are, without a JSON content type. */
export const apiRequest = (path: string, init: ApiRequestInit = {}) => {
  const { body, cookies = {}, method = 'GET' } = init
  const headers = new Headers(init.headers)
  const cookie = Object.entries(cookies).map(([name, value]) => `${name}=${value}`)
  if (cookie.length > 0) {
    headers.set('cookie', cookie.join('; '))
  }
  const json = body !== undefined && Object.getPrototypeOf(body) === Object.prototype
  if (json) {
    headers.set('content-type', 'application/json')
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: Only plain objects are serialized.
  const payload = json ? JSON.stringify(body) : (body as BodyInit | undefined)
  return new NextRequest(new URL(path, 'https://dotabod.com'), { body: payload, headers, method })
}

/** The second argument of a route handler. */
export const routeContext = <Params extends object>(params: Params) => ({
  params: Promise.resolve(params),
})
