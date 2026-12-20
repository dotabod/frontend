import { useSyncExternalStore } from 'react'
import useSWR from 'swr'

import AnnouncementBanner from '@/components/announcement-banner'
import { fetcher } from '@/lib/fetcher'
import { whatsNewSorted } from '@/lib/whats-new'

const BANNER_FRESHNESS_MS = 14 * 24 * 60 * 60 * 1000
const DISMISSED_KEY = 'dotabod-banner-dismissed-slug'
const DISMISS_EVENT = 'dotabod-banner-dismissed'

interface LatestPost {
  slug: string
  title: string
  description: string
  date: string
}

interface BannerProps {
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

const hideUntilHydrated = () => true

const freshTime = (date: string, now: number) => {
  const time = Date.parse(date)
  return time <= now && time >= now - BANNER_FRESHNESS_MS ? time : null
}

const selectAnnouncement = (post: LatestPost | null | undefined, whatsNewPath: string) => {
  const now = Date.now()
  const release = whatsNewSorted.at(0)
  const releaseTime = release ? freshTime(release.releaseDate, now) : null
  const postTime = post ? freshTime(post.date, now) : null
  if (post && postTime !== null && (releaseTime === null || postTime >= releaseTime)) {
    return {
      href: `/blog/${post.slug}`,
      id: post.slug,
      label: 'Read it',
      prefix: 'Fresh on the blog',
      title: post.title,
    }
  }
  if (release && releaseTime !== null) {
    return {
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
}: {
  announcement: NonNullable<ReturnType<typeof selectAnnouncement>>
}) => {
  const dismissed = useSyncExternalStore(
    subscribe,
    () => readDismissal() === announcement.id,
    hideUntilHydrated,
  )
  if (dismissed) {
    return null
  }

  return (
    <AnnouncementBanner
      announcement={announcement}
      onDismiss={() => {
        dismiss(announcement.id)
      }}
    />
  )
}

const Banner = ({ whatsNewPath = '/whats-new' }: BannerProps) => {
  const { data, isLoading } = useSWR<{ post: LatestPost | null }>('/api/latest-post', fetcher)
  const announcement = isLoading ? null : selectAnnouncement(data?.post, whatsNewPath)
  if (!announcement) {
    return null
  }
  return <DismissibleAnnouncement announcement={announcement} />
}

export default Banner
