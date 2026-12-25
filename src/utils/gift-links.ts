export const createGiftLink = (username: string): string => {
  const formattedUsername = username.trim().toLowerCase()

  // Legacy Twitch login names can be 1–25 letters, numbers, or underscores.
  if (!/^[a-z0-9_]{1,25}$/u.test(formattedUsername)) {
    return '/gift'
  }

  return `/${encodeURIComponent(formattedUsername)}/gift`
}
