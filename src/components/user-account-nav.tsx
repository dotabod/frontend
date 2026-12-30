import { BellOutlined } from '@ant-design/icons'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import { Badge, Button, Dropdown, Empty, Popover, Skeleton, Space, Tabs } from 'antd'
import type { MenuProps } from 'antd'
import { clsx } from 'clsx'
import type { Session } from 'next-auth'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import useSWR from 'swr'

import { filterNav, navConfig, navItemToMenuItem } from '@/components/Dashboard/navigation'
import { isDashboardPath } from '@/lib/dashboard-path'
import { fetcher } from '@/lib/fetcher'
import { useNotifications } from '@/lib/hooks/use-notifications'
import { reportActionError } from '@/lib/report-error'
import { signOutAfterSync } from '@/lib/session-sync'
import { SETTINGS_SWR_OPTIONS } from '@/lib/settings-swr'

type NotificationItem = NonNullable<
  ReturnType<typeof useNotifications>['data']
>['notifications'][number]

const PAGE_SIZE = 5
const emptyMessages = {
  all: 'No notifications',
  read: 'No read notifications',
  unread: 'No unread notifications',
}

const groupNotifications = (notifications: NotificationItem[] = []) => {
  // The API already returns newest first. Preserve that order within each tab.
  const read: NotificationItem[] = []
  const unread: NotificationItem[] = []
  for (const item of notifications) {
    if (item.read === true) {
      read.push(item)
    } else {
      unread.push(item)
    }
  }
  return { all: [...unread, ...read], read, unread }
}

const formatGiftType = (type: string, quantity = 1) => {
  switch (type) {
    case 'monthly': {
      return quantity <= 1 ? 'a month of Dotabod Pro' : `${quantity} months of Dotabod Pro`
    }
    case 'annual': {
      return quantity <= 1 ? 'a year of Dotabod Pro' : `${quantity} years of Dotabod Pro`
    }
    case 'lifetime': {
      return 'Dotabod Pro Lifetime'
    }
    default: {
      return 'Dotabod Pro'
    }
  }
}

interface DismissProps {
  onDismiss: (id: string) => void
}

const NotificationCard = ({ item, onDismiss }: DismissProps & { item: NotificationItem }) => {
  const isFeature = item.type === 'NEW_FEATURE'
  const read = item.read === true
  const dismissButton = !read && (
    <Button
      onClick={() => {
        onDismiss(item.id)
      }}
      className={isFeature ? undefined : 'mt-2'}
      size='small'
    >
      Dismiss
    </Button>
  )

  return (
    <div className={clsx('relative mb-2 rounded-lg p-4', read ? 'bg-gray-800/50' : 'bg-gray-800')}>
      <div className='flex items-start justify-between'>
        <div className='font-semibold text-white'>
          {isFeature ? 'New features' : 'Gift Subscription'}
        </div>
        <div className='text-xs text-gray-400'>{new Date(item.createdAt).toLocaleDateString()}</div>
      </div>
      {isFeature ? (
        <>
          <p className='mt-1 text-gray-300'>
            Dotabod now turns on new features automatically. Don&apos;t want new stuff on by
            default? You can opt out anytime.
          </p>
          <div className='mt-2 flex gap-2'>
            <Link href='/dashboard/whats-new'>
              <Button type='primary' size='small'>
                See what&apos;s new
              </Button>
            </Link>
            {dismissButton}
          </div>
        </>
      ) : (
        <>
          <p className='mt-1 text-gray-300'>
            {item.senderName || 'Someone'} has gifted you{' '}
            {formatGiftType(item.giftType, item.giftQuantity)}!
          </p>
          {Boolean(item.giftMessage) && (
            <p className='mt-2 text-gray-400 italic'>&quot;{item.giftMessage}&quot;</p>
          )}
          {dismissButton}
        </>
      )}
    </div>
  )
}

const NotificationList = ({
  items,
  emptyMessage,
  onDismiss,
}: DismissProps & { items: NotificationItem[]; emptyMessage: string }) => {
  const [page, setPage] = useState(1)
  if (items.length === 0) {
    return <Empty description={emptyMessage} className='py-6' />
  }

  const pages = Math.ceil(items.length / PAGE_SIZE)
  const currentPage = Math.min(page, pages)
  const start = (currentPage - 1) * PAGE_SIZE
  return (
    <div className='max-h-80 overflow-y-auto'>
      {items.slice(start, start + PAGE_SIZE).map((item) => (
        <NotificationCard key={item.id} item={item} onDismiss={onDismiss} />
      ))}
      {pages > 1 && (
        <div className='mt-4 flex items-center justify-between'>
          <Space>
            <Button
              type='text'
              size='small'
              disabled={currentPage === 1}
              onClick={() => {
                setPage(currentPage - 1)
              }}
            >
              Previous
            </Button>
            <span className='text-xs text-gray-400'>
              Page {currentPage} of {pages}
            </span>
            <Button
              type='text'
              size='small'
              disabled={currentPage === pages}
              onClick={() => {
                setPage(currentPage + 1)
              }}
            >
              Next
            </Button>
          </Space>
        </div>
      )}
    </div>
  )
}

type NotificationGroups = ReturnType<typeof groupNotifications>

const NotificationPanel = ({
  groups,
  hasError,
  onDismiss,
}: DismissProps & { groups: NotificationGroups; hasError: boolean }) => {
  const [tab, setTab] = useState<keyof NotificationGroups>('all')
  const unread = groups.unread.length
  return (
    <div className='w-full max-w-sm'>
      <div className='mb-3 flex items-center justify-between'>
        <h3 className='text-lg font-semibold text-white'>Notifications</h3>
        {unread > 0 && (
          <span className='rounded-full bg-blue-600 px-2 py-1 text-xs text-white'>
            {unread} new
          </span>
        )}
      </div>

      <Tabs
        activeKey={tab}
        onChange={(key) => {
          if (key === 'all' || key === 'unread' || key === 'read') {
            setTab(key)
          }
        }}
        items={[
          { key: 'all', label: 'All' },
          { key: 'unread', label: unread > 0 ? `Unread (${unread})` : 'Unread' },
          { key: 'read', label: 'Read' },
        ]}
      />

      {hasError ? (
        <div className='py-6 text-center text-gray-400'>
          Unable to load notifications. Please try again later.
        </div>
      ) : (
        <NotificationList
          key={tab}
          items={groups[tab]}
          emptyMessage={emptyMessages[tab]}
          onDismiss={onDismiss}
        />
      )}
    </div>
  )
}

const NotificationBell = () => {
  const result = useNotifications()
  const groups = groupNotifications(result.data?.notifications)
  const hasError = Boolean(result.error)

  const dismissNotification = async (notificationId: string) => {
    try {
      await fetch('/api/notifications', {
        body: JSON.stringify({ notificationId }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      await result.mutate()
    } catch (error) {
      reportActionError('Failed to dismiss notification', error)
    }
  }

  return (
    <Popover
      trigger='click'
      content={
        <NotificationPanel
          groups={groups}
          hasError={hasError}
          onDismiss={(id) => {
            void dismissNotification(id)
          }}
        />
      }
    >
      <div className='me-4 cursor-pointer'>
        <Badge count={hasError ? 0 : groups.unread.length} size='small'>
          <BellOutlined style={{ color: '#fff', fontSize: '20px' }} />
        </Badge>
      </div>
    </Popover>
  )
}

interface UserButtonProps {
  user: Session['user']
  className?: string
}

export const UserButton = ({ user, className }: UserButtonProps) => {
  const pathname = usePathname()
  const [failedAvatar, setFailedAvatar] = useState<string>()
  const avatar = user.image && user.image !== failedAvatar ? user.image : '/images/hero/default.png'

  const shouldFetchSettings = isDashboardPath(pathname)
  const { data, isLoading: isSettingsLoading } = useSWR<{ stream_online?: boolean }>(
    shouldFetchSettings ? '/api/settings' : null,
    fetcher,
    SETTINGS_SWR_OPTIONS,
  )
  const isLive = data?.stream_online === true

  // Account entries (Billing/Gift/Your data) live in this dropdown now. filterNav
  // drops Billing + Your data for impersonators — gating the old dropdown lacked.
  const accountItems = filterNav(navConfig.account, {
    isImpersonating: user.isImpersonating,
  }).map((item) => navItemToMenuItem(item))

  const accountMenuItems: MenuProps['items'] = [
    {
      key: 'dashboard',
      label: (
        <Link href='/dashboard' prefetch={false}>
          Dashboard
        </Link>
      ),
    },
    { type: 'divider' },
    ...accountItems,
    { type: 'divider' },
    {
      key: 'logout',
      label: 'Logout',
      onClick: () => {
        void signOutAfterSync({ callbackUrl: window.location.origin })
      },
    },
  ]

  return (
    <div className={clsx('flex items-center', className)}>
      <NotificationBell />

      {/* User Profile with loading skeleton */}
      <Dropdown menu={{ items: accountMenuItems }}>
        <Link href='/dashboard' prefetch={false}>
          <div className='flex cursor-pointer items-center'>
            <div className='relative'>
              {isLive && (
                <span className='absolute -end-2 -top-2 z-10 rounded-full bg-red-600 px-2 py-0.5 text-xs text-white'>
                  Live
                </span>
              )}

              {/* A hidden lazy image cannot start loading until it gets a layout box. */}
              <Image
                width={40}
                height={40}
                alt='User Avatar'
                src={avatar}
                className='size-10 rounded-full bg-gray-800'
                onError={() => {
                  setFailedAvatar(user.image)
                }}
              />
            </div>

            <div className='ms-3 hidden flex-col sm:flex md:max-lg:in-[.dashboard-toolbar]:hidden'>
              {isSettingsLoading ? (
                <>
                  <Skeleton.Input active size='small' style={{ height: 16, width: 100 }} />
                  <div className='mt-1'>
                    <Skeleton.Input active size='small' style={{ height: 14, width: 80 }} />
                  </div>
                </>
              ) : (
                <>
                  <p className='my-0! max-w-32 truncate text-sm leading-5 font-semibold text-white'>
                    {user.name || 'TECHLEED'}
                  </p>
                  <p className='my-0! text-xs leading-5 text-gray-400'>
                    {isLive ? 'Streaming now' : 'Offline'}
                  </p>
                </>
              )}
            </div>

            <ChevronDownIcon className='ms-2 h-5 w-5 text-gray-400' />
          </div>
        </Link>
      </Dropdown>
    </div>
  )
}

UserButton.displayName = 'UserButton'

interface UserAccountNavProps {
  className?: string
}

export const UserAccountNav = ({ className }: UserAccountNavProps) => {
  const user = useSession().data?.user

  if (!user) {
    return null
  }

  return <UserButton user={user} className={className} />
}
