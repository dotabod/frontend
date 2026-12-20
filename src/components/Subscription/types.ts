// Shared gift subscription info type
export interface GiftInfo {
  hasGifts: boolean
  giftCount: number
  giftMessage: string
  hasLifetime: boolean
  giftSubscriptions?: {
    id: string
    endDate: Date | null
    senderName: string
    giftType: string
    giftQuantity: number
    giftMessage: string
    createdAt: Date
  }[]
}

export type StatusTone = 'success' | 'info' | 'warning' | 'error'
type StatusBadge = 'gold' | 'blue' | 'red' | 'default'

export interface StatusInfo {
  message?: string
  type: StatusTone
  badge: StatusBadge
}

// Shared gift subscription details type
export interface GiftSubInfo {
  message?: string
  senderName?: string
  giftMessage?: string
  giftType?: string
  giftQuantity?: number
}
