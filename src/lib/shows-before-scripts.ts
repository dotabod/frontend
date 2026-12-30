import { isDashboardPath } from '@/lib/dashboard-path'

// Public pages show as soon as their HTML arrives. These wait for React because their server HTML
// looks wrong: antd forms, tables and alerts that scripts/generate-antd-styles.mjs leaves out,
// entrance animations that start invisible, and content only the browser knows. So do the
// dashboard's /overlay page and the widget below it.
const waitsForScripts =
  /^\/(?:(?:contact|cookies|gift|gift-success|maintenance|verify)$|[^/]+\/gift$|overlay(?:\/|$))/u

export const showsBeforeScripts = (pathname: string) =>
  !isDashboardPath(pathname) && !waitsForScripts.test(pathname)
