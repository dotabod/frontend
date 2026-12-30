import type { ExecutionContextLike } from 'vinext/shims/request-context'

const settle = async (sending: Promise<void>) => {
  try {
    await sending
  } catch {
    // The visitor left, or rendering failed. The body's reader gets that error itself.
  }
}

/**
 * The App Router returns a response while its page is still rendering, and links load pages this
 * way. Keeps the request's work, and so its database client, alive until the body has been sent.
 */
export const holdUntilSent = (
  response: Response,
  context: Pick<ExecutionContextLike, 'waitUntil'>,
): Response => {
  if (response.body === null) {
    return response
  }
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  context.waitUntil(settle(response.body.pipeTo(writable)))
  return new Response(readable, response)
}
