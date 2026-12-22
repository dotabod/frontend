interface Replay {
  startBuffering: () => void
  stop: (options?: { flush?: boolean }) => Promise<void>
}

/**
 * Turns session replay on and off as consent and routes change. `install` runs on the first
 * opt-in, because Sentry starts writing to session storage as soon as replay is added.
 */
export const createReplayGate = (install: () => Replay) => {
  let replay: Replay | null = null
  let recording = false
  return (allowed: boolean) => {
    if (allowed === recording) {
      return
    }
    recording = allowed
    if (!allowed) {
      // Drop what was buffered. Nothing more should leave the browser.
      void replay?.stop({ flush: false })
    } else if (replay === null) {
      replay = install()
    } else {
      replay.startBuffering()
    }
  }
}
