import { buildLocalFetchOptions } from '@/lib/lna'

interface InstallerOptions {
  port: number
  userId: string
  onProgress: (step: 2 | 3) => void
  onReady: () => void
}

// Only one request can be in flight. A slow status response must never cause a
// second installation, and a failed token request must not stop future checks.
export const startInstallerPoll = ({ port, userId, onProgress, onReady }: InstallerOptions) => {
  const controller = new AbortController()
  const { signal } = controller
  const options = buildLocalFetchOptions(
    { headers: { 'Content-Type': 'application/json' }, method: 'GET', signal },
    'loopback',
  )
  const base = `http://localhost:${port}`
  let timeout: number
  const check = async () => {
    try {
      const status = await fetch(`${base}/status`, options)
      if (!signal.aborted && status.ok) {
        onReady()
        const result = await fetch(`${base}/token?token=${encodeURIComponent(userId)}`, options)
        if (!signal.aborted && result.ok) {
          onProgress(2)
          timeout = window.setTimeout(() => {
            onProgress(3)
          }, 3000)
          return
        }
      }
    } catch {
      // The installer may not be running yet.
    }
    if (!signal.aborted) {
      timeout = window.setTimeout(() => {
        void check()
      }, 3000)
    }
  }
  timeout = window.setTimeout(() => {
    void check()
  }, 3000)
  return () => {
    controller.abort()
    window.clearTimeout(timeout)
  }
}
