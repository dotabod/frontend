import { reportError } from '@/lib/report-error'

// Contexts look like `handleRefund(ch_123)`. Splitting off the ID lets Sentry group repeats.
const CONTEXT = /^(?<operation>[^(]+)\((?<target>.*)\)$/u

export const withErrorHandling = async function withErrorHandling<T>(
  operation: () => Promise<T>,
  context: string,
  userId?: string,
): Promise<T | null> {
  try {
    return await operation()
  } catch (error) {
    const parts = CONTEXT.exec(context)?.groups
    if (userId !== undefined && userId !== '') {
      console.error(`${context} failed for user ${userId}`)
    }
    reportError(`Error in ${parts?.operation ?? context}`, error, { target: parts?.target })
    return null
  }
}
