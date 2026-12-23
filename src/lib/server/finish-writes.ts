import type { ExecutionContextLike } from 'vinext/shims/request-context'

/**
 * Cloudflare may cancel a request's work when the browser goes away. A write that has arrived
 * must still finish, because the user already sees it as made.
 */
export const finishWrite = async (
  context: Pick<ExecutionContextLike, 'waitUntil'>,
  render: () => Promise<Response>,
): Promise<Response> => {
  const response = render()
  context.waitUntil(Promise.allSettled([response]))
  return await response
}
