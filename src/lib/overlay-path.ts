/** The pages OBS loads: /overlay/[userId] and its widget. Plain /overlay is a dashboard page. */
export const isOverlayPath = (pathname: string | null) => /^\/overlay\/[^/]/u.test(pathname ?? '')
