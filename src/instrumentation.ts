export const register = async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('../sentry.server.config')
  }
}
export { captureRequestError as onRequestError } from '@sentry/nextjs'
