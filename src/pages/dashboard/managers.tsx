import { Button, notification, Select, Tag } from 'antd'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import type { ReactElement } from 'react'
import { useState } from 'react'
import useSWR from 'swr'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import ModeratedChannels from '@/components/Dashboard/moderated-channels'
import ErrorBoundary from '@/components/error-boundary'
import { useSubscription } from '@/hooks/use-subscription'
import { fetcher } from '@/lib/fetcher'
import { reportActionError } from '@/lib/report-error'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { useTrack } from '@/lib/track'
import { Card } from '@/ui/card'
import { canAccessFeature } from '@/utils/subscription'

const ModeratorsPage = () => {
  const track = useTrack()
  const session = useSession()
  const isImpersonating = session.data?.user?.isImpersonating === true
  const { subscription } = useSubscription()
  const tierAccess = canAccessFeature('managers', subscription)

  const {
    data: approvedMods,
    isLoading: loadingApprovedMods,
    mutate,
  } = useSWR<
    {
      moderatorChannelId: number
      createdAt: string
    }[]
  >(isImpersonating ? null : '/api/get-approved-moderators', fetcher)
  const { data: moderatorList, isLoading: loadingModList } = useSWR<
    {
      user_id: string
      user_login: string
      user_name: string
    }[]
  >(isImpersonating ? null : '/api/get-moderators', fetcher)

  const [loading, setLoading] = useState(false)
  const [draft, setDraft] = useState<string[]>()
  const selectedModerators =
    draft ?? approvedMods?.map((mod) => String(mod.moderatorChannelId)) ?? []

  const handleApprove = async () => {
    // Set loading state
    setLoading(true)
    track('approve_moderators_start')

    try {
      const data = await fetch('/api/approve-moderator', {
        body: JSON.stringify({
          moderatorChannelIds: selectedModerators,
        }),
        headers: {
          'Content-Type': 'application/json',
        },
        method: 'POST',
      })
      if (data.ok) {
        await mutate()
        setDraft(undefined)
        notification.success({ title: 'Managers updated' })
        track('approve_moderators_success')
      } else {
        notification.error({ title: 'Could not update managers' })
        track('approve_moderators_failure', { status: data.status })
      }
    } catch (error) {
      reportActionError('Could not update channel managers', error)
      notification.error({
        title: 'Could not update managers',
      })
      track('approve_moderators_failure', {
        error: error instanceof Error ? error.message : 'Unexpected error',
      })
    }
    setLoading(false)
  }

  // If user is impersonating, return null (this is handled by the parent component)
  if (isImpersonating) {
    return null
  }

  return (
    <>
      <Head>
        <title>Dotabod | Team access</title>
      </Head>
      <Header title='Team access' />

      {/* Show the mod card for mods who haven't selected a streamer yet */}
      <ErrorBoundary>
        <Card
          title={
            <div className='flex items-center gap-2'>
              Manage another channel <Tag>Moderator</Tag>
            </div>
          }
        >
          <p>Choose a streamer who has granted you access and has an active subscription.</p>
          <ModeratedChannels />
        </Card>
      </ErrorBoundary>

      {/* Only show the approve managers card for streamers */}
      <ErrorBoundary>
        <Card
          title={<div className='flex items-center gap-2'>Channel managers</div>}
          feature='managers'
        >
          <div className='subtitle'>
            <p>
              Managers can change features, commands, and settings. They cannot access setup,
              download the GSI config, or view your overlay URL.
            </p>
          </div>

          <div className='flex max-w-sm flex-col gap-4'>
            <Select<string[]>
              disabled={!tierAccess.hasAccess || loading || loadingApprovedMods}
              showSearch={{ optionFilterProp: 'label' }}
              loading={loadingModList || loadingApprovedMods}
              mode='multiple'
              style={{ width: '100%' }}
              aria-label='Channel managers'
              placeholder='Select moderators'
              value={selectedModerators}
              onChange={setDraft}
              options={
                Array.isArray(moderatorList)
                  ? moderatorList.map((moderator) => ({
                      disabled: moderator.user_id === '843245458',
                      label: moderator.user_name,
                      value: moderator.user_id,
                    }))
                  : []
              }
            />
            <Button
              type='primary'
              onClick={() => {
                void handleApprove()
              }}
              loading={loading}
              disabled={!tierAccess.hasAccess || loading || loadingApprovedMods}
            >
              Save managers
            </Button>
          </div>
        </Card>
      </ErrorBoundary>
    </>
  )
}

ModeratorsPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/managers',
        description: 'Manage moderators and channel managers for your Dotabod account.',
        noindex: true,
        title: 'Managers | Dotabod Dashboard',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()

export default ModeratorsPage
