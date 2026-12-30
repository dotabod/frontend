/**
 * Changes the current URL's query without asking the server for the page again.
 * `useSearchParams` follows it. A null value removes the parameter.
 */
export const replaceQuery = (changes: Record<string, string | null>) => {
  const url = new URL(window.location.href)
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) {
      url.searchParams.delete(key)
    } else {
      url.searchParams.set(key, value)
    }
  }
  window.history.replaceState(null, '', url)
}
