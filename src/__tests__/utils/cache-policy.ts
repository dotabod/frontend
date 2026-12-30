import { withPagePolicy } from '@/lib/server/page-policy'

/** The Cache-Control a visitor would get from a page, given the code that loads it. */
export const cachePolicy = async (load: () => Promise<void>) => {
  const response = await withPagePolicy(async () => {
    await load()
    return new Response(null, {
      headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/html' },
    })
  })
  return response.headers.get('Cache-Control')
}
