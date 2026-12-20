export type NavLink = [label: string, href: string, tooltip?: string]

// Single source of truth for marketing links so the desktop header, the mobile
// menu (Header.tsx), and the footer all stay in sync instead of drifting apart.
export const primaryNavLinks: NavLink[] = [
  ['Streamers', '/streamers', 'Browse Dota 2 streamers live right now'],
  ['Pricing', '/#pricing'],
  ['Blog', '/blog'],
  ["What's New", '/whats-new', 'Follow the latest Dotabod features and releases'],
  ['Gift Pro', '/gift', 'Gift Dotabod Pro to your favorite streamer'],
  ['Contact Us', '/contact'],
]

// Footer-only links (legal + community). The footer renders primary + these.
const bottomNavLinks: NavLink[] = [
  ['Privacy Policy', '/privacy-policy'],
  ['Terms of Service', '/terms-of-service'],
  ['Cookie Policy', '/cookies'],
  ['GitHub', 'https://github.com/dotabod'],
  ['Discord', 'https://discord.dotabod.com'],
]

export const footerNavLinks = [...primaryNavLinks, ...bottomNavLinks]
