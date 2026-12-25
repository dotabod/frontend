// Only ever import this lazily. It keeps Session Replay out of the JavaScript every page loads.
// @sentry/nextjs takes Replay from @sentry/react, but only its browser build exports it.
export { replayIntegration } from '@sentry/react'
