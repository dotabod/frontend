import { AnimatePresence, m } from 'framer-motion'

import { Card } from '@/components/card'
import { Settings } from '@/lib/default-settings'
import { useIsDevMode } from '@/lib/hooks/use-is-dev-mode'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { motionProps } from '@/ui/utils'

import { useChatMessages } from './chat-state'

export const ChatMessagesOverlay = () => {
  const chatMessages = useChatMessages()
  const isDevMode = useIsDevMode()
  const res = useTransformRes({ returnInput: false })
  const isRight = useSettingEnabled(Settings.minimapRight)
  const isEnabled = useSettingEnabled(Settings.autoTranslate)

  // Show messages if autoTranslate is enabled OR if we're in dev mode (for testing)
  if (chatMessages.length === 0 || (!isEnabled && !isDevMode)) {
    return null
  }

  return (
    <m.div
      key='chat-messages-overlay'
      {...motionProps}
      className='absolute z-50'
      id='chat-messages-overlay'
      style={{
        bottom: res({ h: 120 }),
        ...(isRight ? { left: 0 } : { right: 0 }),
      }}
    >
      <Card
        style={{
          fontSize: res({
            w: 16,
          }),
          maxWidth: res({
            w: 300,
          }),
        }}
        id='auto-translate-card'
      >
        <div className='space-y-2'>
          <AnimatePresence>
            {chatMessages.map((msg) => (
              <m.div
                key={msg.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.3 }}
                className='font-medium text-white'
              >
                {msg.message}
              </m.div>
            ))}
          </AnimatePresence>
        </div>
      </Card>
    </m.div>
  )
}
