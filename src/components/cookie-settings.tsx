import { Checkbox, Collapse, Divider, Table, Tag, Typography } from 'antd'
import type { CheckboxChangeEvent } from 'antd/es/checkbox'
import Link from 'next/link'

import type { CookiePreferences } from '@/lib/cookie-manager'

import type { getCookieCategories } from './cookie-consent'

const { Title, Paragraph } = Typography

interface CookieSettingsProps {
  categories: ReturnType<typeof getCookieCategories>
  preferences: CookiePreferences
  onChange: (key: keyof CookiePreferences) => (event: CheckboxChangeEvent) => void
}

const CookieSettings = ({ categories, preferences, onChange }: CookieSettingsProps) => {
  const isPreference = (key: string): key is keyof typeof categories =>
    Object.hasOwn(categories, key)
  return (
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
                  onChange={onChange(key)}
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
                            render: (text: string) => (text === 'current' ? 'This website' : text),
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
  )
}

export default CookieSettings
