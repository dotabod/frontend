export const formatDate = function formatDate(dateString: string | Date) {
  // Create a date object, handling timezone issues
  const date = new Date(dateString)

  // Use UTC methods to avoid timezone conversion problems
  const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))

  return utcDate.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
    year: 'numeric',
  })
}

// Server and browser must render the same text, or React reports a hydration mismatch, so both
// the locale and the time zone are fixed rather than taken from the visitor's browser.
const monthYearFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  timeZone: 'UTC',
  year: 'numeric',
})

export const formatMonthYear = function formatMonthYear(date: string | Date): string {
  return monthYearFormat.format(new Date(date))
}
