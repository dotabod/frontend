import { GiftOutlined } from '@ant-design/icons'
import { App, Space, Typography } from 'antd'
import type { EffectCallback } from 'react'
import { useEffect, useEffectEvent } from 'react'

const { Text } = Typography

interface GiftNotificationProps {
  senderName: string
  giftMessage?: string
  giftType: 'monthly' | 'annual' | 'lifetime'
  giftQuantity?: number
  id: string
  totalNotifications?: number
}

const getGiftTypeDisplay = (type: GiftNotificationProps['giftType'], quantity: number) => {
  if (type === 'lifetime') {
    return 'Dotabod Pro Lifetime'
  }
  const unit = type === 'annual' ? 'year' : 'month'
  return quantity > 1 ? `${quantity} ${unit}s of Dotabod Pro` : `a ${unit} of Dotabod Pro`
}

export const useGiftNotification = (gift: GiftNotificationProps | null, onDismiss: () => void) => {
  const { notification } = App.useApp()
  const {
    id,
    senderName = '',
    giftType,
    giftMessage,
    giftQuantity = 1,
    totalNotifications = 1,
  } = gift ?? {}
  const dismiss = useEffectEvent(onDismiss)
  useEffect((): ReturnType<EffectCallback> => {
    if (giftType === undefined || id === undefined) {
      return
    }
    const giftTypeDisplay = getGiftTypeDisplay(giftType, giftQuantity)
    const key = `gift-notification-${id}`

    notification.success({
      className: 'gift-notification',
      description: (
        <Space direction='vertical' size='small'>
          <Text>
            {senderName || 'Someone'} has gifted you {giftTypeDisplay}!
          </Text>
          {giftMessage !== undefined && giftMessage !== '' && (
            <Text italic>&quot;{giftMessage}&quot;</Text>
          )}
          {totalNotifications > 1 && (
            <Text type='secondary'>You have {totalNotifications} unread gift notifications.</Text>
          )}
        </Space>
      ),
      // Don't auto-close
      duration: 0,
      icon: <GiftOutlined style={{ color: '#52c41a' }} />,
      key,
      message: "You've received a gift!",
      onClose: () => {
        dismiss()
      },
      placement: 'bottomLeft',
    })

    return () => {
      notification.destroy(key)
    }
  }, [id, senderName, giftType, giftQuantity, giftMessage, totalNotifications, notification])
}
