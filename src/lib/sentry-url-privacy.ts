const REDACTED = '[Filtered]'

// The path has to start with /overlay/, which leaves /overlay and /images/overlay/... alone.
// The bracket check keeps the route name, /overlay/[userId].
const overlayPath =
  /(?<before>(?:^|[\s"'=(,]|:\/\/[^/\s?#]*)\/overlay\/)(?!\[)[^/?#&\s"'<>():,]+/giu
const settingsQuery = /(?<path>\/settings(?:\/[^?#\s]*)?\?)(?<query>[^#\s"']+)/giu

const settingsUrl = /\/settings(?:[/?#]|$)/iu
const queryKeys = new Set(['url.query', 'http.query', 'query_string'])

const redactQueryId = (query: string) =>
  query.replaceAll(/(?<before>^\??|&)id=[^&#]+/giu, `$<before>id=${REDACTED}`)

/** Removes the overlay ID from every overlay and settings URL in the text. */
export const redactOverlayId = (text: string) =>
  text
    .replaceAll(overlayPath, `$<before>${REDACTED}`)
    .replaceAll(
      settingsQuery,
      (_match, path: string, query: string) => `${path}${redactQueryId(query)}`,
    )

/* oxlint-disable anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type -- Sentry payloads hold arbitrary values. This walks them to find strings and returns everything else as it was. */
const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const redactValue = (value: unknown): unknown => {
  if (typeof value === 'string') {
    return redactOverlayId(value)
  }
  if (Array.isArray(value)) {
    return value.map(redactValue)
  }
  if (!isPlainObject(value)) {
    return value
  }
  // A query stored on its own doesn't say which URL it came from, but its neighbours do.
  const describesSettings = Object.values(value).some(
    (entry) => typeof entry === 'string' && settingsUrl.test(entry),
  )
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      describesSettings && queryKeys.has(key) && typeof entry === 'string'
        ? redactQueryId(entry)
        : redactValue(entry),
    ]),
  )
}
/* oxlint-enable anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type */

const redactFields = <T extends object>(target: T, fields: readonly (keyof T)[]): T => {
  const copy = { ...target }
  for (const field of fields) {
    if (copy[field] !== undefined) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- SAFETY: redactValue only replaces text inside strings, so the shape stays the same.
      copy[field] = redactValue(copy[field]) as T[typeof field]
    }
  }
  return copy
}

interface RedactableEvent {
  breadcrumbs?: unknown
  contexts?: unknown
  exception?: unknown
  extra?: unknown
  logentry?: unknown
  message?: unknown
  request?: unknown
  tags?: unknown
  transaction?: unknown
}

/** For `beforeSend`. Skips SDK metadata, which is never sent and refers back to itself. */
export const redactEvent = <E extends RedactableEvent>(event: E): E =>
  redactFields(event, [
    'breadcrumbs',
    'contexts',
    'exception',
    'extra',
    'logentry',
    'message',
    'request',
    'tags',
    'transaction',
  ])

interface RedactableSpan {
  attributes: object
  name: string
}

/** For `beforeSendSpan`. */
export const redactSpan = <S extends RedactableSpan>(span: S): S => {
  const redacted = redactFields(span, ['attributes', 'name'])
  // Page-load spans copy the route parameters, and /overlay/[userId] has the ID as one.
  if ('userId' in redacted.attributes) {
    redacted.attributes = { ...redacted.attributes, userId: REDACTED }
  }
  return redacted
}
