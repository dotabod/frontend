import { clsx } from 'clsx'
import { AnimatePresence, m } from 'framer-motion'
import { GiftIcon } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import type { EffectCallback } from 'react'

interface GiftSubscriptionAlertProps {
  senderName: string
  giftType: string
  giftQuantity: number
  giftMessage?: string
  onComplete?: () => void
  className?: string
  preview?: boolean
}

const GiftSubscriptionAlert = ({
  senderName,
  giftType,
  giftQuantity,
  giftMessage,
  onComplete,
  className,
  preview = false,
}: GiftSubscriptionAlertProps) => {
  const [visible, setVisible] = useState(true)
  const finish = useEffectEvent(() => onComplete?.())
  const unit = giftType === 'annual' ? 'Year' : 'Month'
  const period = giftQuantity === 1 ? unit : `${unit}s`
  const duration = giftType === 'lifetime' ? 'Lifetime' : `${giftQuantity} ${period}`

  useEffect((): ReturnType<EffectCallback> => {
    if (preview) {
      return
    }
    const hide = setTimeout(() => {
      setVisible(false)
    }, 10_000)
    // Finish after the half-second exit animation.
    const complete = setTimeout(() => {
      finish()
    }, 10_500)
    return () => {
      clearTimeout(hide)
      clearTimeout(complete)
    }
  }, [preview])

  // Set appropriate animation properties based on preview mode
  const initialAnimation = preview ? {} : { opacity: 0, y: -50 }
  const animateAnimation = preview ? { opacity: 1 } : { opacity: 1, y: 0 }
  const exitAnimation = preview ? { opacity: 0 } : { opacity: 0, y: -50 }

  return (
    <AnimatePresence>
      {visible && (
        <m.div
          initial={initialAnimation}
          animate={animateAnimation}
          exit={exitAnimation}
          transition={{ duration: 0.5 }}
          className={clsx(
            preview ? '' : 'fixed top-4 left-1/2 z-50 -translate-x-1/2 transform',
            'flex flex-col items-center',
            className,
          )}
        >
          <div className='bg-opacity-90 rounded-lg border-2 border-purple-500 bg-purple-900 p-4 shadow-lg'>
            <div className='mb-2 flex items-center justify-center'>
              <GiftIcon className='mr-2 h-8 w-8 text-yellow-400' />
              <h2 className='text-xl font-bold text-white'>Gift Subscription Received!</h2>
            </div>

            <div className='text-center text-white'>
              <p className='text-lg'>
                <span className='font-bold text-yellow-400'>{senderName}</span> gifted you
              </p>
              <p className='my-1 text-xl font-bold text-green-400'>{duration} of Dotabod Pro</p>

              {giftMessage !== undefined && giftMessage.length > 0 && (
                <div className='rounded-md bg-purple-800 p-2'>
                  <span className='text-2xl text-gray-200'>{giftMessage}</span>
                </div>
              )}
            </div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  )
}

export default GiftSubscriptionAlert
