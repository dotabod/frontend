import { Alert, Button, Card, Input, InputNumber, message, Select, Space, Typography } from 'antd'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import type React from 'react'
import { useState } from 'react'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import { useNotifications } from '@/lib/hooks/use-notifications'
import { reportActionError } from '@/lib/report-error'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import type { NextPageWithLayout } from '@/pages/_app'

const { Text, Paragraph } = Typography

const TestGiftPage: NextPageWithLayout = () => {
  const { status } = useSession()
  const [loading, setLoading] = useState(false)
  const [giftType, setGiftType] = useState<string>('monthly')
  const [giftMessage, setGiftMessage] = useState<string>(
    'This is a test gift message. Enjoy your subscription!',
  )
  const [giftQuantity, setGiftQuantity] = useState<number>(1)
  const [messageApi, contextHolder] = message.useMessage()

  const { data: giftNotificationData } = useNotifications()

  const createTestNotification = async () => {
    if (status !== 'authenticated') {
      messageApi.error('You must be logged in to create a test notification')
      return
    }

    setLoading(true)
    try {
      const response = await fetch(`/api/test-gift-notification?giftType=${giftType}`, {
        body: JSON.stringify({
          giftMessage,
          giftQuantity,
        }),
        headers: {
          'Content-Type': 'application/json',
        },
        method: 'POST',
      })

      if (response.ok) {
        messageApi.success('Test gift notification created')
      } else {
        messageApi.error('Failed to create test notification')
      }
    } catch (error) {
      reportActionError('Could not create the test notification', error)
      messageApi.error('Failed to create test notification')
    }
    setLoading(false)
  }

  return (
    <>
      {contextHolder}
      <Head>
        <title>Test Gift Notification | Dotabod</title>
      </Head>
      <Header title='Test gift notification' />
      <Card className='max-w-2xl'>
        {status === 'loading' && <Paragraph>Loading...</Paragraph>}
        {status === 'unauthenticated' && (
          <Paragraph>You must be logged in to use this page.</Paragraph>
        )}
        {status === 'authenticated' && (
          <Space orientation='vertical' style={{ width: '100%' }}>
            <Paragraph>Create a test notification in your dashboard.</Paragraph>

            {giftNotificationData?.hasLifetime === true && (
              <Alert
                type='info'
                title='You already have a Lifetime subscription. In a real scenario, users would not be able to gift you additional subscriptions.'
                style={{ marginBottom: 16 }}
              />
            )}

            <div style={{ marginBottom: 16 }}>
              <Text strong>Gift Type:</Text>
              <Select
                aria-label='Gift type'
                className='mt-2 w-full'
                value={giftType}
                onChange={(value) => {
                  setGiftType(value)
                  if (value === 'lifetime') {
                    setGiftQuantity(1)
                  }
                }}
                options={[
                  { label: 'Monthly', value: 'monthly' },
                  { label: 'Annual', value: 'annual' },
                  { label: 'Lifetime', value: 'lifetime' },
                ]}
              />
            </div>

            {giftType !== 'lifetime' && (
              <div style={{ marginBottom: 16 }}>
                <Text strong>Quantity:</Text>
                <InputNumber
                  aria-label='Quantity'
                  style={{ marginLeft: 8, width: 100 }}
                  min={1}
                  max={100}
                  value={giftQuantity}
                  onChange={(value) => {
                    setGiftQuantity(Number(value) || 1)
                  }}
                />
                <Text style={{ marginLeft: 8 }}>{giftType === 'monthly' ? 'months' : 'years'}</Text>
              </div>
            )}

            <div style={{ marginBottom: 16 }}>
              <Text strong>Gift Message:</Text>
              <Input.TextArea
                aria-label='Gift message'
                rows={3}
                value={giftMessage}
                onChange={(e) => {
                  setGiftMessage(e.target.value)
                }}
                style={{ marginTop: 8 }}
              />
            </div>

            <Button
              type='primary'
              onClick={() => {
                void createTestNotification()
              }}
              loading={loading}
            >
              Create Test Notification
            </Button>
          </Space>
        )}
      </Card>
    </>
  )
}

TestGiftPage.getLayout = function getLayout(page: React.ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/admin/test-gift',
        description: 'Test gift notification for Dotabod',
        noindex: true,
        title: 'Test Gift Notification | Dotabod',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess({ requireAdmin: true })

export default TestGiftPage
