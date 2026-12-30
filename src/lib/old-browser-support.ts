/**
 * OBS 28 to 30 embeds Chromium 103, which lacks these. A single missing one stops every script on
 * the page, and streamers can't update that browser without updating OBS.
 *
 * This is inline source because it has to run before any bundled module does. Add a function here
 * when browser code, or a package it uses, starts needing a newer one.
 */
export const oldBrowserSupport = `(() => {
  const add = (target, name, value) => {
    if (!(name in target)) {
      Object.defineProperty(target, name, { configurable: true, value, writable: true })
    }
  }
  add(Array.prototype, 'toSorted', function toSorted(compare) {
    return Array.from(this).sort(compare)
  })
  add(Promise, 'withResolvers', function withResolvers() {
    const parts = {}
    parts.promise = new this((resolve, reject) => {
      parts.resolve = resolve
      parts.reject = reject
    })
    return parts
  })
  add(URL, 'canParse', (url, base) => {
    try {
      return Boolean(new URL(url, base))
    } catch {
      return false
    }
  })
})()`
