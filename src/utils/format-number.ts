// A bare toLocaleString() renders 8,507 on the server but 8 507 or 8.507 in a Russian or German
// browser, a hydration mismatch on every page that shows an MMR (Sentry DOTABOD-FRONTEND-9Q).
const countFormat = new Intl.NumberFormat('en-US')

export const formatCount = function formatCount(value: number): string {
  return countFormat.format(value)
}
