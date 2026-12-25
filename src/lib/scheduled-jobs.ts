import { captureException, flush } from '@sentry/nextjs'

// Sentry sends events in the background, and a cron run ends as soon as scheduled() resolves, which
// cancels any send still in flight. Request handlers get this wait from the Sentry SDK itself.
const FLUSH_TIMEOUT_MS = 2000

interface ErrorReporter {
  capture: (error: Error) => void
  flush: (timeoutMs: number) => Promise<boolean>
}

const sentryReporter: ErrorReporter = {
  capture: (error) => {
    captureException(error)
  },
  flush,
}

/** Runs the jobs in order. One that throws is reported and fails the run, but the rest still run. */
export const runScheduledJobs = async function runScheduledJobs(
  jobs: (() => Promise<void>)[],
  reporter: ErrorReporter = sentryReporter,
): Promise<void> {
  const failures: Error[] = []
  for (const job of jobs) {
    try {
      // oxlint-disable-next-line no-await-in-loop, react-doctor/async-await-in-loop -- Later jobs rely on earlier ones having finished.
      await job()
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error))
      failures.push(failure)
      reporter.capture(failure)
    }
  }
  await reporter.flush(FLUSH_TIMEOUT_MS)
  if (failures[0] !== undefined) {
    throw failures[0]
  }
}
