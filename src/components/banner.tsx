import { useSyncExternalStore } from 'react'

import AnnouncementBanner from '@/components/announcement-banner'
import latestPostData from '@/generated/latest-post.json'
import { useHydrated } from '@/lib/hooks/use-hydrated'
import { whatsNewSorted } from '@/lib/whats-new'

const BANNER_FRESHNESS_MS = 14 * 24 * 60 * 60 * 1000
const DISMISSED_KEY = 'dotabod-banner-dismissed-slug'
const DISMISS_EVENT = 'dotabod-banner-dismissed'

interface LatestPost {
  slug: string
  title: string
  date: string
}

interface BannerProps {
  latestPost?: LatestPost | null
  whatsNewPath?: '/whats-new' | '/dashboard/whats-new'
}

let unsavedDismissal: string | null = null

const readDismissal = () => {
  try {
    return unsavedDismissal ?? localStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

const dismiss = (id: string) => {
  try {
    localStorage.setItem(DISMISSED_KEY, id)
    unsavedDismissal = null
  } catch {
    // Storage may be disabled. Still dismiss the announcement in this document.
    unsavedDismissal = id
  }
  // Browsers only send storage events to other documents.
  window.dispatchEvent(new Event(DISMISS_EVENT))
}

const subscribe = (notify: () => void) => {
  const onStorage = (event: StorageEvent) => {
    if (event.key === DISMISSED_KEY || event.key === null) {
      unsavedDismissal = null
      notify()
    }
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(DISMISS_EVENT, notify)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(DISMISS_EVENT, notify)
  }
}

const notDismissed = () => false

// Without the time now, everything counts as fresh.
const freshTime = (date: string, now: number | null) => {
  const time = Date.parse(date)
  return now === null || (time <= now && time >= now - BANNER_FRESHNESS_MS) ? time : null
}

// The server's copy starts hidden. This runs as the HTML is parsed and shows a fresh one that
// hasn't been dismissed, before anything paints.
const showBeforePaint = ({ id, date }: { id: string; date: string }) =>
  `{const age=Date.now()-${Date.parse(date)};let seen;try{seen=localStorage.getItem('${DISMISSED_KEY}')}catch{}if(age>=0&&age<=${BANNER_FRESHNESS_MS}&&seen!==${JSON.stringify(id)})document.currentScript.previousElementSibling.hidden=false}`

const selectAnnouncement = (post: LatestPost | null, whatsNewPath: string, checkAge: boolean) => {
  const now = checkAge ? Date.now() : null
  const release = whatsNewSorted.at(0)
  const releaseTime = release ? freshTime(release.releaseDate, now) : null
  const postTime = post ? freshTime(post.date, now) : null
  if (post && postTime !== null && (releaseTime === null || postTime >= releaseTime)) {
    return {
      date: post.date,
      href: `/blog/${post.slug}`,
      id: post.slug,
      label: 'Read it',
      prefix: 'Fresh on the blog',
      title: post.title,
    }
  }
  if (release && releaseTime !== null) {
    return {
      date: release.releaseDate,
      href: `${whatsNewPath}#${release.id}`,
      id: `whats-new:${release.id}`,
      label: "See what's new",
      prefix: 'New in Dotabod',
      title: release.title,
    }
  }
  return null
}

const DismissibleAnnouncement = ({
  announcement,
  hidden,
}: {
  announcement: NonNullable<ReturnType<typeof selectAnnouncement>>
  hidden: boolean
}) => {
  const dismissed = useSyncExternalStore(
    subscribe,
    () => readDismissal() === announcement.id,
    notDismissed,
  )
  if (dismissed) {
    return null
  }

  return (
    <AnnouncementBanner
      announcement={announcement}
      hidden={hidden}
      onDismiss={() => {
        dismiss(announcement.id)
      }}
    />
  )
}

const Banner = ({ latestPost = latestPostData, whatsNewPath = '/whats-new' }: BannerProps) => {
  const hydrated = useHydrated()
  // The server renders the banner, or it would push the page down when React takes over. Its clock
  // isn't the visitor's and a page can outlive the two weeks, so until then render the newest one
  // whatever its age and leave the choice to the script.
  const announcement = selectAnnouncement(latestPost, whatsNewPath, hydrated)
  if (!announcement) {
    return null
  }
  return (
    <>
      <DismissibleAnnouncement announcement={announcement} hidden={!hydrated} />
      {/* oxlint-disable-next-line react-doctor/nextjs-no-native-script -- next/script runs after the parse, too late to beat the first paint. */}
      {!hydrated && <script>{showBeforePaint(announcement)}</script>}
    </>
  )
}

export default Banner
