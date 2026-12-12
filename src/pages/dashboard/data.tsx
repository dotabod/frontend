import { ExclamationCircleOutlined } from '@ant-design/icons'
import { Button, Modal, message, Space, Typography } from 'antd'
import { signOut, useSession } from 'next-auth/react'
import Head from 'next/head'
import type { ReactElement } from 'react'
import { useState } from 'react'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { useTrack } from '@/lib/track'
import { Card } from '@/ui/card'

const { Text, Paragraph } = Typography
const { confirm } = Modal

const DataPage = () => {
  const { data: session } = useSession()
  const [loading, setLoading] = useState<'export' | 'delete' | null>(null)
  const track = useTrack()
  if (session?.user?.isImpersonating) {
    return null
  }

  const handleExportData = async () => {
    try {
      track('export_data')
      setLoading('export')
      const response = await fetch('/api/manage-data', {
        body: JSON.stringify({ action: 'export' }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })

      if (!response.ok) {
        throw new Error("We couldn't export your data.")
      }

      const data = await response.json()

      // Create and download file
      const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: 'application/json' })
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'dotabod-data.json'
      document.body.append(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)

      message.success('Your data export has been downloaded.')
    } catch (error) {
      message.error("We couldn't export your data. Try again in a moment.")
      console.error(error)
    } finally {
      setLoading(null)
    }
  }

  const handleDeleteAccount = () => {
    track('delete_account')
    confirm({
      cancelText: 'Keep my account',
      content: (
        <div>
          <Paragraph>This permanently:</Paragraph>
          <ul>
            <li>Erases your profile, settings, and preferences</li>
            <li>Cancels any active Dotabod subscription</li>
            <li>Deletes your saved Dota 2 match history</li>
            <li>Disconnects your Twitch and Steam accounts</li>
            <li>Invalidates your overlay URL and Dota 2 token</li>
          </ul>
          <Paragraph>You can&apos;t undo this.</Paragraph>
        </div>
      ),
      icon: <ExclamationCircleOutlined />,
      okText: 'Delete my account',
      okType: 'danger',
      async onOk() {
        try {
          setLoading('delete')
          const response = await fetch('/api/manage-data', {
            body: JSON.stringify({ action: 'delete' }),
            headers: { 'Content-Type': 'application/json' },
            method: 'POST',
          })

          if (!response.ok) {
            throw new Error("We couldn't delete your account.")
          }

          message.success('Your account has been deleted. Signing you out…', 0)
          void signOut({ callbackUrl: '/', redirect: true })
        } catch (error) {
          message.error("We couldn't delete your account. Try again or contact support.")
          console.error(error)
        } finally {
          setLoading(null)
        }
      },
      title: 'Delete your Dotabod account?',
    })
  }

  if (!session) {
    return null
  }

  if (session.user.isImpersonating) {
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
          <Space direction='vertical' className='w-full' size='large'>
            <Text>You&apos;ll get a JSON file with:</Text>
            <ul className='grid list-disc gap-x-8 gap-y-1 ps-4 @xl:grid-cols-2'>
              <li>Account details</li>
              <li>Settings and preferences</li>
              <li>Connected Twitch account</li>
              <li>Connected Steam accounts</li>
              <li>Saved Dota 2 match history</li>
              <li>Approved team managers</li>
            </ul>
            <Button
              key='export'
              type='primary'
              size='large'
              onClick={handleExportData}
              loading={loading === 'export'}
              className='max-sm:w-full'
            >
              Download my data
            </Button>
          </Space>
        </Card>

        <Card title='Delete your account' className='border-red-400/30!'>
          <div className='subtitle'>
            Permanently removes everything we have about your account. You can&apos;t undo this.
          </div>
          <Space direction='vertical' className='w-full' size='large'>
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
