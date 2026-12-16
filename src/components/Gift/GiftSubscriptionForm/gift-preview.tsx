import TwitchChat from '@/components/twitch-chat'
import { Card } from '@/ui/card'

interface GiftPreviewProps {
  senderName: string
  giftMessage: string
}

export const GiftPreview = ({ senderName, giftMessage }: GiftPreviewProps) => {
  const giftChatMessage = (
    <>
      {senderName === 'Anonymous' ? (
        <span className='space-x-1'>
          <span>A gift sub for Dotabod Pro was just gifted anonymously!</span>
          {giftMessage && <span>{giftMessage}</span>}
        </span>
      ) : (
        <span className='space-x-1'>
          <span>
            A gift sub for Dotabod Pro was just gifted by{' '}
            <span className='font-semibold text-purple-300'>{senderName}</span>!
          </span>
          {giftMessage && <span>{giftMessage}</span>}
        </span>
      )}
    </>
  )

  return (
    <Card className='rounded-2xl! border-white/10! bg-[#151927]! wrap-anywhere shadow-none!'>
      <h2 className='text-lg font-semibold tracking-tight text-gray-100'>
        How it lands in their chat
      </h2>

      <div className='mt-5'>
        <span className='mb-2 block text-xs font-medium tracking-[0.2em] text-gray-400 uppercase'>
          Twitch chat
        </span>
        <TwitchChat
          className='max-w-none rounded-xl border-white/10! bg-[#0d101a] px-3.5 py-3'
          responses={[giftChatMessage]}
        />
      </div>
    </Card>
  )
}
