// Overlays stay open in OBS for hours, and each background request would become its own trace.
// Keep the trailing slash: /overlay itself is a dashboard page.
export const traceSampleRate = (pathname: string) => (pathname.startsWith('/overlay/') ? 0 : 0.5)
