import { captureException } from '@sentry/nextjs'

/**
 * Logs a failure and sends it to Sentry. Use it wherever an error is caught and not rethrown.
 *
 * `operation` names what failed and stays the same every time, so it can be searched and alerted
 * on. `context` goes to Sentry: record IDs are fine, but leave out user IDs, which double as
 * overlay tokens, along with emails and request bodies.
 */
export const reportError = (
  operation: string,
  cause: unknown,
  context?: Record<string, string | number | null | undefined>,
): void => {
  console.error(`${operation}:`, cause, ...(context === undefined ? [] : [context]))
  captureException(cause instanceof Error ? cause : new Error(operation, { cause }), {
    extra: context,
    tags: { operation },
  })
}

// Sentry adds the host to the browser's message, as in "Failed to fetch (dotabod.com)".
const NETWORK_FAILURE =
  /^(?:Failed to fetch|Load failed|Network Error|NetworkError when attempting to fetch resource\.?)(?: \([^)]+\))?$/u

export const isNetworkFailure = (cause: unknown): boolean =>
  cause instanceof Error && NETWORK_FAILURE.test(cause.message)

/**
 * Reports a failed browser action. Dropped connections and cancelled requests stay out of Sentry:
 * they are common, nothing here can fix them, and they would bury real failures.
 */
export const reportActionError = (operation: string, cause: unknown): void => {
  if (cause instanceof Error && (cause.name === 'AbortError' || isNetworkFailure(cause))) {
    console.warn(`${operation}:`, cause)
    return
  }
  reportError(operation, cause)
}
