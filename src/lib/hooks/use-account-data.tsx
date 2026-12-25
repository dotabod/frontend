import { ExclamationCircleOutlined } from '@ant-design/icons'
import { App, Typography } from 'antd'
import { useState } from 'react'
import { z } from 'zod'

import { reportActionError } from '@/lib/report-error'
import { signOutAfterSync } from '@/lib/session-sync'
import { useTrack } from '@/lib/track'

const { Paragraph } = Typography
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

/** Exports or deletes the signed-in user's own account. Deleting asks for confirmation first. */
export const useAccountData = () => {
  const [loading, setLoading] = useState<'export' | 'delete' | null>(null)
  const track = useTrack()
  const { message, modal } = App.useApp()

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

  return { handleDeleteAccount, handleExportData, loading }
}
