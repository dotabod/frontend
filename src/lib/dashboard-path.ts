/** A streamer's profile can be /dashboard_guy, so this matches the whole segment. */
export const isDashboardPath = (pathname: string) => /^\/dashboard(?:\/|$)/u.test(pathname)
