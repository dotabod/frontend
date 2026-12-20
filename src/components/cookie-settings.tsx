import { Button, Checkbox, Collapse, Divider, Drawer, Table, Tag, Typography } from 'antd'
import Link from 'next/link'
import { useState } from 'react'

import { cookieCategories as categories } from '@/lib/cookie-categories'
import type { CookiePreferences } from '@/lib/cookie-manager'

const { Title, Paragraph } = Typography

interface CookieSettingsProps {
  initial: CookiePreferences
  onAccept: () => void
  onReject: () => void
  onClose: () => void
  onSave: (draft: CookiePreferences) => void
}

const isPreference = (key: string): key is keyof typeof categories => Object.hasOwn(categories, key)

const CookieSettings = ({ initial, onSave, onClose, onAccept, onReject }: CookieSettingsProps) => {
  const [preferences, setPreferences] = useState(initial)
  return (
    <Drawer
      title='Cookie Preferences'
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
          <Button onClick={onReject}>Reject All</Button>
          <Button onClick={onAccept}>Accept All</Button>
          <Button
            className='col-span-2'
            type='primary'
            onClick={() => {
              onSave(preferences)
            }}
          >
            Save Preferences
          </Button>
        </div>
      }
    >
      <div style={{ margin: '0 auto', maxWidth: '1000px' }}>
        <Paragraph>
          Cookies are small data files that are placed on your computer or mobile device when you
          visit a website. Cookies are widely used by website owners to make their websites work, or
          to work more efficiently, as well as to provide reporting information.
        </Paragraph>
        <Paragraph>
          <Link href='/cookies'>Read our full Cookie Policy</Link>
        </Paragraph>

        <Divider />

        {/* Cookie categories */}
        <div>
          {Object.entries(categories).map(([key, category]) => {
            if (!isPreference(key)) {
              return null
            }
            return (
              <div key={key} style={{ marginBottom: '24px' }}>
                <div style={{ alignItems: 'center', display: 'flex', marginBottom: '8px' }}>
                  <Checkbox
                    checked={preferences[key]}
                    aria-label={category.title}
                    onChange={(event) => {
                      setPreferences({ ...preferences, [key]: event.target.checked })
                    }}
                    // Necessary cookies can't be disabled
                    disabled={key === 'necessary'}
                  />
                  <Title level={5} style={{ margin: 0, marginInlineStart: '8px' }}>
                    {category.title} Cookies
                  </Title>
                </div>
                <Paragraph style={{ marginInlineStart: '24px' }}>{category.description}</Paragraph>

                {/* Cookie details collapsible panel */}
                <Collapse
                  style={{ marginBottom: '16px', marginInlineStart: '24px' }}
                  items={[
                    {
                      children: (
                        <Table
                          rowKey='name'
                          dataSource={category.cookies}
                          scroll={{ x: 'max-content' }}
                          columns={[
                            {
                              dataIndex: 'name',
                              key: 'name',
                              render: (text, record) => (
                                <span>
                                  {text}{' '}
                                  {'pattern' in record && record.pattern === true && (
                                    <Tag color='blue'>Pattern</Tag>
                                  )}
                                </span>
                              ),
                              title: 'Name',
                            },
                            {
                              dataIndex: 'domain',
                              key: 'domain',
                              render: (text: string) =>
                                text === 'current' ? 'This website' : text,
                              title: 'Domain',
                            },
                            {
                              dataIndex: 'description',
                              key: 'description',
                              title: 'Description',
                            },
                            {
                              dataIndex: 'expiry',
                              key: 'expiry',
                              title: 'Expiry',
                            },
                          ]}
                          pagination={false}
                          size='small'
                        />
                      ),
                      key: `${key}-cookies`,
                      label: `View ${category.cookies.length} cookie${category.cookies.length === 1 ? '' : 's'}`,
                    },
                  ]}
                />
              </div>
            )
          })}
        </div>
      </div>
    </Drawer>
  )
}

export default CookieSettings
