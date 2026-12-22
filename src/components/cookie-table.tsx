import { Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'

import type { ListedCookie } from '@/lib/cookie-categories'

const columns: ColumnsType<ListedCookie> = [
  { dataIndex: 'name', key: 'name', title: 'Name' },
  {
    dataIndex: 'domain',
    key: 'domain',
    render: (domain: string) => (domain === 'current' ? 'This website' : domain),
    title: 'Domain',
  },
  { dataIndex: 'description', key: 'description', title: 'What it does' },
  { dataIndex: 'expiry', key: 'expiry', title: 'Kept for' },
]

export const CookieTable = ({ cookies }: { cookies: ListedCookie[] }) => (
  <Table
    rowKey='name'
    dataSource={cookies}
    columns={columns}
    pagination={false}
    scroll={{ x: 640 }}
    size='small'
  />
)
