// Hyperdrive sometimes loses its connection to the origin database in the middle of a query
// (Sentry DOTABOD-FRONTEND-15T and DOTABOD-FRONTEND-15C). A read can safely run again on a fresh
// connection. A write is never retried, because the first attempt may already have committed.
const DROPPED_CONNECTION_MESSAGES = [
  'Egress connection severed outside of Hyperdrive',
  'Connection to the origin database was lost',
  'Connection terminated unexpectedly',
  'Timed out while creating a new server connection',
  'Node shutting down',
]

const READ_OPERATIONS = new Set([
  'aggregate',
  'count',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'findUnique',
  'findUniqueOrThrow',
  'groupBy',
  'readOverlaySettings',
])

// The Prisma pg adapter raises Hyperdrive's error as a DriverAdapterError with the same message,
// and raises pg's own error unchanged when the socket closes. Prisma may wrap either one.
export const isDroppedConnectionError = function isDroppedConnectionError(cause: unknown): boolean {
  if (!(cause instanceof Error)) {
    return false
  }
  // Prisma 7 reports a reset socket as P1017 without pg's message.
  if ('code' in cause && cause.code === 'P1017') {
    return true
  }
  return (
    DROPPED_CONNECTION_MESSAGES.some((message) => cause.message.includes(message)) ||
    isDroppedConnectionError(cause.cause)
  )
}

// Prisma can leave errorCode unset when the initial connection times out.
// Distinguish this from a dropped connection: retrying immediately would
// make the request wait through another full connection timeout.
export const isDatabaseUnavailable = (error: Error): boolean => {
  if ('code' in error && error.code === 'P1001') {
    return true
  }
  if ('errorCode' in error && error.errorCode === 'P1001') {
    return true
  }
  return error.message.includes("Can't reach database server") || isDroppedConnectionError(error)
}

export const retryReadOnDroppedConnection = async function retryReadOnDroppedConnection<T>(
  operation: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!READ_OPERATIONS.has(operation) || !isDroppedConnectionError(error)) {
      throw error
    }
    console.warn(`Retrying ${operation} after the database connection dropped`)
    return await run()
  }
}
