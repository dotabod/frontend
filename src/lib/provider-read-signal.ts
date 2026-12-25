// The slowest normal replies take almost 9 seconds (7TV), so a shorter limit would fail reads that
// work today.
const READ_TIMEOUT_MS = 10_000

/**
 * Ends a read from another service that hangs, including one that stalls partway through the body.
 * Never use it on a call that creates or changes something: that call may still have gone through.
 */
export const providerReadSignal = () => AbortSignal.timeout(READ_TIMEOUT_MS)
