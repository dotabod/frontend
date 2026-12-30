import type { NextRequest } from 'next/server'

const BODY_LIMIT = 1024 * 1024

export type RouteParams = Partial<Record<string, string | string[]>>

export type RouteHandler<Params extends RouteParams = RouteParams> = (
  request: NextRequest,
  context: { params: Promise<Params> },
) => Promise<Response>

/**
 * Query and route parameters together. A repeated query key becomes an array. A route parameter
 * wins over a query key of the same name.
 */
export const readQuery = (request: NextRequest, params: RouteParams = {}) => {
  const { searchParams } = request.nextUrl
  const query: RouteParams = {}
  for (const key of new Set(searchParams.keys())) {
    const values = searchParams.getAll(key)
    query[key] = values.length > 1 ? values : values[0]
  }
  return { ...query, ...params }
}

interface ParsedBody {
  body: unknown
  /** Return this instead of handling the request. */
  error?: Response
}

const tooLarge = (): ParsedBody => ({
  body: null,
  error: Response.json({ error: 'Body exceeded 1mb limit' }, { status: 413 }),
})

/**
 * Reads JSON, form and text bodies by content type. Some dashboard calls send JSON without a
 * content type, so those arrive as a string. Signed webhooks must use `request.text()` instead.
 */
export const readBody = async (request: Request): Promise<ParsedBody> => {
  if (Number(request.headers.get('content-length') ?? '0') > BODY_LIMIT) {
    return tooLarge()
  }
  const text = await request.text()
  if (text.length > BODY_LIMIT) {
    return tooLarge()
  }
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (type === 'application/json' || type === 'application/ld+json') {
    try {
      return { body: text === '' ? {} : JSON.parse(text) }
    } catch {
      return { body: null, error: Response.json({ error: 'Invalid JSON' }, { status: 400 }) }
    }
  }
  if (type === 'application/x-www-form-urlencoded') {
    return { body: Object.fromEntries(new URLSearchParams(text)) }
  }
  return { body: text }
}
