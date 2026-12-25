import { Button, Space, Typography } from 'antd'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import type { ReactElement } from 'react'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import { useAccountData } from '@/lib/hooks/use-account-data'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { Card } from '@/ui/card'

const { Text } = Typography

const DataPage = () => {
  const { data: session } = useSession()
  const { handleDeleteAccount, handleExportData, loading } = useAccountData()
  if (!session || session.user.isImpersonating) {
    return null
  }

  return (
    <>
      <Head>
        <title>Dotabod | Your data</title>
      </Head>
      <Header title='Your data' />

      <div className='max-w-3xl space-y-6'>
        <Card title='Export your data'>
          <Space orientation='vertical' className='w-full' size='large'>
            <Text>You&apos;ll get a JSON file with:</Text>
            <ul className='grid list-disc gap-x-8 gap-y-1 ps-4 @xl:grid-cols-2'>
              <li>Account details</li>
              <li>Settings and preferences</li>
              <li>Connected Twitch account</li>
              <li>Connected Steam accounts</li>
              <li>Saved Dota 2 match history</li>
              <li>Approved team managers</li>
              <li>Subscriptions and payment records</li>
            </ul>
            <Button
              key='export'
              type='primary'
              size='large'
              onClick={() => {
                void handleExportData()
              }}
              loading={loading === 'export'}
              className='max-sm:w-full'
            >
              Download my data
            </Button>
          </Space>
        </Card>

        <Card title='Delete your account' className='border-red-400/30!'>
          <div className='subtitle'>
            Permanently removes your account, settings, match history and support history. You
            can&apos;t undo this.
          </div>
          <Space orientation='vertical' className='w-full' size='large'>
            <Button
              key='delete'
              danger
              size='large'
              onClick={handleDeleteAccount}
              loading={loading === 'delete'}
              className='max-sm:w-full'
            >
              Delete my account
            </Button>
          </Space>
        </Card>
      </div>
    </>
  )
}

DataPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/data',
        description: 'Export a copy of your Dotabod account data, or delete your account.',
        noindex: true,
        title: 'Your data | Dotabod Dashboard',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()

export default DataPage
