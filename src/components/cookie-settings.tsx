import { Alert, Button, Checkbox, Collapse, Drawer, Typography } from 'antd'
import Link from 'next/link'
import { useState } from 'react'

import { CookieTable } from '@/components/cookie-table'
import { categoryOrder, cookieCategories } from '@/lib/cookie-categories'
import type { CookiePreferences } from '@/lib/cookie-manager'

const { Title, Paragraph } = Typography

interface CookieSettingsProps {
  initial: CookiePreferences
  onAccept: () => void
  onReject: () => void
  onClose: () => void
  onSave: (draft: CookiePreferences) => void
  optedOut: boolean
}

const isLocked = (key: keyof CookiePreferences, optedOut: boolean) =>
  key === 'necessary' || (optedOut && (key === 'analytics' || key === 'marketing'))

const CookieSettings = ({
  initial,
  onSave,
  onClose,
  onAccept,
  onReject,
  optedOut,
}: CookieSettingsProps) => {
  const [preferences, setPreferences] = useState(initial)
  return (
    <Drawer
      title='Your privacy choices'
      rootClassName='privacy-choices-drawer'
      placement='bottom'
      onClose={onClose}
      open
      height={600}
      width='100%'
      style={{ maxWidth: '100%' }}
      styles={{
        body: {
          paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
          paddingTop: '20px',
        },
        footer: {
          paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
        },
        wrapper: {
          maxHeight: '100dvh',
        },
      }}
      footer={
        <div className='mx-auto grid max-w-[1000px] grid-cols-2 gap-2 sm:flex sm:justify-end'>
          <Button onClick={onReject}>Reject all</Button>
          <Button onClick={onAccept}>Accept all</Button>
          <Button
            className='col-span-2'
            type='primary'
            onClick={() => {
              onSave(preferences)
            }}
          >
            Save choices
          </Button>
        </div>
      }
    >
      <div className='mx-auto max-w-[1000px]'>
        {optedOut && (
          <Alert
            className='mb-4!'
            type='success'
            showIcon
            message='Opt-Out Request Honored'
            description='Your browser sends a Global Privacy Control signal, so analytics and marketing stay off. To change that, turn the signal off in your browser.'
          />
        )}
        <Paragraph>
          Optional cookies stay off unless you turn them on. You can change this whenever you like.
          Our <Link href='/cookies'>Cookie Policy</Link> has the details.
        </Paragraph>

        {categoryOrder.map((key) => {
          const category = cookieCategories[key]
          return (
            <div key={key} className='mb-6'>
              <div className='mb-2 flex items-center'>
                <Checkbox
                  checked={preferences[key]}
                  aria-label={category.title}
                  onChange={(event) => {
                    setPreferences({ ...preferences, [key]: event.target.checked })
                  }}
                  disabled={isLocked(key, optedOut)}
                />
                <Title level={5} style={{ margin: 0, marginInlineStart: '8px' }}>
                  {category.title}
                </Title>
              </div>
              <Paragraph style={{ marginInlineStart: '24px' }}>{category.description}</Paragraph>
              <Collapse
                style={{ marginInlineStart: '24px' }}
                items={[
                  {
                    children: <CookieTable cookies={category.cookies} />,
                    key: `${key}-cookies`,
                    label: `View ${category.cookies.length} items`,
                  },
                ]}
              />
            </div>
          )
        })}
      </div>
    </Drawer>
  )
}

export default CookieSettings
