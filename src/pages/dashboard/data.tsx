import { ExclamationCircleOutlined } from '@ant-design/icons'
import { App, Button, Space, Typography } from 'antd'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import type { ReactElement } from 'react'
import { useState } from 'react'
import { z } from 'zod'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import { reportActionError } from '@/lib/report-error'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { signOutAfterSync } from '@/lib/session-sync'
import { useTrack } from '@/lib/track'
import { Card } from '@/ui/card'

const { Text, Paragraph } = Typography
const requestData = async (action: 'export' | 'delete') => {
  const response = await fetch('/api/manage-data', {
    body: JSON.stringify({ action }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })
  if (!response.ok) {
    throw new Error(`Could not ${action} account data`)
  }
  return response
}

const exportPayload = z.object({ data: z.unknown() })
const deletePayload = z.object({ supportHistoryDeleted: z.boolean() })

const downloadData = async () => {
  const response = await requestData('export')
  const result: unknown = await response.json()
  const { data } = exportPayload.parse(result)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = window.URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = 'dotabod-data.json'
    link.click()
  } finally {
    window.URL.revokeObjectURL(url)
  }
}

const leave = () => {
  void signOutAfterSync({ callbackUrl: '/' })
}

const DataPage = () => {
  const { data: session } = useSession()
  const [loading, setLoading] = useState<'export' | 'delete' | null>(null)
  const track = useTrack()
  const { message, modal } = App.useApp()
  if (!session || session.user.isImpersonating) {
    return null
  }

  const handleExportData = async () => {
    try {
      track('export_data')
      setLoading('export')
      await downloadData()

      message.success('Your data export has been downloaded.')
    } catch (error) {
      message.error("We couldn't export your data. Try again in a moment.")
      reportActionError('Could not export account data', error)
    }
    setLoading(null)
  }

  const handleDeleteAccount = () => {
    track('delete_account')
    modal.confirm({
      cancelText: 'Keep my account',
      content: (
        <div>
          <Paragraph>This permanently:</Paragraph>
          <ul>
            <li>Erases your profile, settings, and preferences</li>
            <li>Cancels any active Stripe or PayPal subscription</li>
            <li>Deletes your saved Dota 2 match history</li>
            <li>Disconnects your Twitch and Steam accounts</li>
            <li>Invalidates your overlay URL and Dota 2 token</li>
            <li>Erases your support chats and contact record</li>
          </ul>
          <Paragraph>
            You can&apos;t undo this. Payment companies keep the transaction records the law
            requires.
          </Paragraph>
        </div>
      ),
      icon: <ExclamationCircleOutlined />,
      okText: 'Delete my account',
      okType: 'danger',
      async onOk() {
        try {
          setLoading('delete')
          const response = await requestData('delete')
          const { supportHistoryDeleted } = deletePayload.parse(await response.json())
          if (supportHistoryDeleted) {
            message.success('Your account has been deleted. Signing you out…', 0)
            leave()
          } else {
            modal.warning({
              content:
                "We couldn't confirm that your support history was erased too. Email privacy@dotabod.com from the address on your account and we'll finish it by hand.",
              okText: 'Sign out',
              onOk: leave,
              title: 'Your account has been deleted',
            })
          }
        } catch (error) {
          message.error("We couldn't delete your account. Try again or contact support.")
          reportActionError('Could not delete the account', error)
        }
        setLoading(null)
      },
      title: 'Delete your Dotabod account?',
    })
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
