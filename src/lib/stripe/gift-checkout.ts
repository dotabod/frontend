export interface GiftPriceInfo {
  annual: string
  lifetime: string
}

export type GiftDuration = 'annual' | 'lifetime' | 'monthly'
type GiftTextField = 'message' | 'senderName'

interface GiftText {
  giftMessage?: string
  giftSenderName?: string
}

export const getGiftDuration = (
  priceId: string,
  giftPriceInfo: GiftPriceInfo | undefined,
): GiftDuration => {
  if (priceId === giftPriceInfo?.lifetime) {
    return 'lifetime'
  }

  if (priceId === giftPriceInfo?.annual) {
    return 'annual'
  }

  return 'monthly'
}

export const getGiftTextValidationError = async (
  { giftMessage, giftSenderName }: GiftText,
  isProfane: (text: string) => Promise<boolean>,
): Promise<GiftTextField | undefined> => {
  if (giftMessage !== undefined && giftMessage !== '' && (await isProfane(giftMessage))) {
    return 'message'
  }

  if (giftSenderName !== undefined && giftSenderName !== '' && (await isProfane(giftSenderName))) {
    return 'senderName'
  }

  return undefined
}
