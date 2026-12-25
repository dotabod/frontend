interface Replay {
  startBuffering: () => void
  stop: (options?: { flush?: boolean }) => Promise<void>
}

/**
 * Turns session replay on and off as consent and routes change. `load` runs on the first
 * opt-in and resolves to an installer. The installer only runs if replay is still allowed by
 * then, because Sentry starts writing to session storage as soon as replay is added.
 */
export const createReplayGate = (load: () => Promise<() => Replay>) => {
  let replay: Replay | null = null
  let allowed = false
  let loading = false

  const install = async () => {
    loading = true
    try {
      const add = await load()
      // Consent or the route can change while replay loads.
      if (allowed) {
        replay = add()
      }
    } catch {
      // Replay is optional. The page works without it, and the next opt-in tries again.
    } finally {
      loading = false
    }
  }

  return (next: boolean) => {
    if (next === allowed) {
      return
    }
    allowed = next
    if (replay === null) {
      if (allowed && !loading) {
        void install()
      }
    } else if (allowed) {
      replay.startBuffering()
    } else {
      // Drop what was buffered. Nothing more should leave the browser.
      void replay.stop({ flush: false })
    }
  }
}
