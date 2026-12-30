import { readBody } from '@/lib/api/request'

/**
 * Reads a webhook that is only accepted as JSON. A form body counts as no body, so the route
 * answers 400 to it. The Pages Router did the same: its parsed forms failed `instanceof Object`.
 */
export const readWebhookBody = async (request: Request): ReturnType<typeof readBody> => {
  const { body, error } = await readBody(request)
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  return { body: type === 'application/x-www-form-urlencoded' ? undefined : body, error }
}
