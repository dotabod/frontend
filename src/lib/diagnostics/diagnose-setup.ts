export type BrowserProbeStatus = 'idle' | 'running' | 'passed' | 'failed'

type SetupDiagnosisCode =
  | 'checking'
  | 'healthy'
  | 'browser_blocked'
  | 'obs_page_missing'
  | 'obs_socket_missing'
  | 'gsi_missing'
  | 'gsi_stale'

interface DiagnoseSetupInput {
  browserProbe: BrowserProbeStatus
  gsiLastSeenAt: string | null
  overlayPageLastSeenAt: string | null
  overlaySocketLastSeenAt: string | null
  now?: number
}

type SetupSeverity = 'success' | 'info' | 'warning' | 'error'

interface SetupDiagnosis {
  code: SetupDiagnosisCode
  severity: SetupSeverity
}

// The backend throttles last-seen writes, so a healthy signal can be minutes old.
// Keep this above its write interval plus one missed 60-second overlay heartbeat.
const FRESH_MS = 5 * 60 * 1000
const DIAGNOSTIC_PAYLOAD_BYTES = 64 * 1024

export const isCompleteDiagnosticPayload = function isCompleteDiagnosticPayload(
  byteLength: number,
): boolean {
  return byteLength === DIAGNOSTIC_PAYLOAD_BYTES
}

const isFresh = function isFresh(timestamp: string | null, now: number): boolean {
  if (timestamp === null || timestamp === '') {
    return false
  }
  const parsed = Date.parse(timestamp)
  return Number.isFinite(parsed) && now - parsed <= FRESH_MS
}

export const diagnoseSetup = function diagnoseSetup({
  browserProbe,
  gsiLastSeenAt,
  overlayPageLastSeenAt,
  overlaySocketLastSeenAt,
  now = Date.now(),
}: DiagnoseSetupInput): SetupDiagnosis {
  if (browserProbe === 'idle' || browserProbe === 'running') {
    return { code: 'checking', severity: 'info' }
  }
  if (browserProbe === 'failed') {
    return { code: 'browser_blocked', severity: 'error' }
  }

  if (!isFresh(overlayPageLastSeenAt, now)) {
    return { code: 'obs_page_missing', severity: 'warning' }
  }
  if (!isFresh(overlaySocketLastSeenAt, now)) {
    return { code: 'obs_socket_missing', severity: 'error' }
  }
  if (gsiLastSeenAt === null || gsiLastSeenAt === '') {
    return { code: 'gsi_missing', severity: 'warning' }
  }
  if (!isFresh(gsiLastSeenAt, now)) {
    return { code: 'gsi_stale', severity: 'warning' }
  }

  return { code: 'healthy', severity: 'success' }
}
