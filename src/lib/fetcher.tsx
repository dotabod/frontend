import type { Prisma } from '@prisma/client'

class FetchError extends Error {
  readonly status: number
  readonly info: Prisma.JsonValue

  constructor(status: number, info: Prisma.JsonValue) {
    super('An error occurred while fetching the data.')
    this.name = 'FetchError'
    this.status = status
    this.info = info
  }
}

// Endpoint types come from the caller. Unspecified responses remain ordinary
// JSON and require validation before accessing endpoint-specific properties.
export function fetcher<Data = Prisma.JsonValue>(url: string): Promise<Data>
export async function fetcher(url: string): Promise<Prisma.JsonValue> {
  const response: Pick<Response, 'status' | 'ok'> & {
    json: () => Promise<Prisma.JsonValue>
  } = await fetch(url)
  const json = response.json()
  if (!response.ok) {
    throw new FetchError(response.status, await json.catch(() => null))
  }
  return await json
}
