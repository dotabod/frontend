import {
  Button,
  Empty,
  Form,
  Input,
  Modal,
  message,
  Popconfirm,
  Space,
  Spin,
  Table,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import { Suspense, useState } from 'react'
import type { ReactElement } from 'react'
import useSWR from 'swr'
import { z } from 'zod'

import CommandDetail from '@/components/Dashboard/command-detail'
import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import ErrorBoundary from '@/components/error-boundary'
import { CountryFlag } from '@/components/Overlay/country-flag'
import { fetcher } from '@/lib/fetcher'
import type { NotablePlayer } from '@/lib/notable-players-db'
import { reportActionError } from '@/lib/report-error'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import type { NextPageWithLayout } from '@/pages/_app'
import { Card } from '@/ui/card'

const { Text } = Typography

// Form schema for creating/updating a notable player
const notablePlayerSchema = z.object({
  account_id: z.coerce.number().int().positive({ error: 'Account ID must be a positive number' }),
  country_code: z
    .string()
    .length(2, { error: 'Use the 2-letter ISO country code' })
    .optional()
    .or(z.literal('')),
  name: z.string().min(1, { error: 'Name is required' }).max(50),
})

type NotablePlayerFormValues = z.infer<typeof notablePlayerSchema>

const PlayerFields = ({ isEditMode }: { isEditMode: boolean }) => (
  <>
    {' '}
    <Form.Item
      name='account_id'
      label='Account ID'
      rules={[{ message: 'Account ID is required', required: true }]}
    >
      <Input type='number' disabled={isEditMode} />
    </Form.Item>
    <Form.Item
      name='name'
      label='Player name'
      rules={[{ message: 'Player name is required', required: true }]}
    >
      <Input maxLength={50} showCount />
    </Form.Item>
    <Form.Item
      name='country_code'
      label='Country Code'
      help={
        <div>
          <Text type='secondary'>
            Adds the player&apos;s country flag.{' '}
            <a
              href='https://www.iban.com/country-codes'
              target='_blank'
              rel='noopener noreferrer'
              className='ms-1'
            >
              View ISO country codes
            </a>
          </Text>
        </div>
      }
    >
      <Input placeholder='e.g. us' maxLength={2} />
    </Form.Item>
  </>
)

const NotablePlayersPage: NextPageWithLayout = () => {
  const { data: session } = useSession()
  const {
    data: notablePlayers = [],
    error: loadError,
    isValidating,
    mutate: fetchNotablePlayers,
  } = useSWR<NotablePlayer[], Error>('/api/notable-players', fetcher)
  const [saving, setSaving] = useState(false)
  const loadFailed = loadError !== undefined
  const isLoading = saving || isValidating
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [currentPlayerId, setCurrentPlayerId] = useState<string | null>(null)
  const [form] = Form.useForm<NotablePlayerFormValues>()
  const [messageApi, contextHolder] = message.useMessage()
  const [pageSize, setPageSize] = useState(10)

  const isEditMode = currentPlayerId !== null

  const handleOpenAddModal = () => {
    form.resetFields()
    setCurrentPlayerId(null)
    setIsModalOpen(true)
  }

  const handleOpenEditModal = (player: NotablePlayer) => {
    form.setFieldsValue({
      account_id: Number(player.account_id),
      country_code: player.country_code ?? '',
      name: player.name,
    })
    setCurrentPlayerId(player.id)
    setIsModalOpen(true)
  }

  const handleSubmit = async (values: NotablePlayerFormValues) => {
    const validated = notablePlayerSchema.safeParse(values)
    if (!validated.success) {
      for (const issue of validated.error.issues) {
        messageApi.error(`${issue.path.join('.')}: ${issue.message}`)
      }
      return
    }

    setSaving(true)
    try {
      const url =
        currentPlayerId === null
          ? '/api/notable-players'
          : `/api/notable-players/${currentPlayerId}`
      const response = await fetch(url, {
        body: JSON.stringify(validated.data),
        headers: { 'Content-Type': 'application/json' },
        method: isEditMode ? 'PUT' : 'POST',
      })
      if (response.ok) {
        messageApi.success(isEditMode ? 'Player updated' : 'Player added')
        setIsModalOpen(false)
        void fetchNotablePlayers()
      } else if (response.status === 409) {
        messageApi.error('A player with this account ID already exists')
      } else {
        messageApi.error('Failed to save notable player')
      }
    } catch (error) {
      reportActionError('Could not save the notable player', error)
      messageApi.error('Failed to save notable player')
    }
    setSaving(false)
  }

  const handleDelete = async (id: string) => {
    setSaving(true)
    try {
      const response = await fetch(`/api/notable-players/${id}`, { method: 'DELETE' })
      if (response.ok) {
        messageApi.success('Player deleted')
        void fetchNotablePlayers()
      } else {
        messageApi.error('Failed to delete notable player')
      }
    } catch (error) {
      reportActionError('Could not delete the notable player', error)
      messageApi.error('Failed to delete notable player')
    }
    setSaving(false)
  }

  const columns: ColumnsType<NotablePlayer> = [
    {
      dataIndex: 'name',
      ellipsis: { showTitle: false },
      key: 'name',
      render: (text: string) => (
        <Text strong ellipsis={{ tooltip: text }}>
          {text}
        </Text>
      ),
      title: 'Name',
      width: 240,
    },
    {
      dataIndex: 'account_id',
      key: 'account_id',
      title: 'Account ID',
    },
    {
      dataIndex: 'country_code',
      key: 'country_code',
      render: (code: string | null) =>
        code !== null && code !== '' ? (
          <Suspense fallback='-'>
            <CountryFlag code={code} fallback='-' />
          </Suspense>
        ) : (
          '-'
        ),
      title: 'Country',
    },
    {
      dataIndex: 'addedBy',
      key: 'addedBy',
      render: (text: string | null) => {
        const name = text ?? session?.user?.name ?? '-'
        if (name === '-') {
          return name
        }
        return (
          <a href={`https://twitch.tv/${name}`} target='_blank' rel='noopener noreferrer'>
            {name}
          </a>
        )
      },
      title: 'Added By',
    },
    {
      align: 'right',
      key: 'actions',
      render: (_, record) => (
        <Space size='middle'>
          <Tooltip title='Edit player'>
            <Button
              icon={<Pencil className='h-4 w-4' />}
              type='text'
              onClick={() => {
                handleOpenEditModal(record)
              }}
              disabled={isLoading}
            />
          </Tooltip>
          <Popconfirm
            title='Delete player'
            description='Are you sure you want to delete this player?'
            onConfirm={() => {
              void handleDelete(record.id)
            }}
            okText='Delete'
            cancelText='Cancel'
            okButtonProps={{ danger: true }}
          >
            <Button
              icon={<Trash2 className='h-4 w-4 text-red-500' />}
              type='text'
              disabled={isLoading}
            />
          </Popconfirm>
        </Space>
      ),
      title: 'Actions',
    },
  ]

  return (
    <>
      {contextHolder}
      <Head>
        <title>Dotabod | Notable players</title>
      </Head>

      <Header
        title='Notable players'
        subtitle='Choose who appears on your overlay and in replies to !np.'
      />

      <details className='text-sm'>
        <summary className='w-fit cursor-pointer text-purple-300'>
          Preview the !np chat reply
        </summary>
        <div className='mt-3'>{CommandDetail.commandNP.response(null, false)}</div>
      </details>

      <ErrorBoundary>
        <Card>
          <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
            <h2 className='text-base font-semibold text-gray-100'>Player list</h2>
            {notablePlayers.length > 0 && (
              <Button
                type='primary'
                icon={<Plus className='h-4 w-4' />}
                onClick={handleOpenAddModal}
                loading={isLoading}
              >
                Add player
              </Button>
            )}
          </div>

          {loadFailed && (
            <div
              role='alert'
              className='flex flex-wrap items-center justify-between gap-3 text-gray-300'
            >
              Couldn’t load the player list.
              <Button
                onClick={() => {
                  void fetchNotablePlayers()
                }}
              >
                Try again
              </Button>
            </div>
          )}
          {isLoading && notablePlayers.length === 0 && (
            <div className='flex items-center justify-center py-12'>
              <Spin size='large' />
            </div>
          )}
          {!isLoading && !loadFailed && notablePlayers.length === 0 && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='No players added yet'>
              <Button
                type='primary'
                onClick={handleOpenAddModal}
                icon={<Plus className='h-4 w-4' />}
              >
                Add your first player
              </Button>
            </Empty>
          )}
          {notablePlayers.length > 0 && (
            <Table
              columns={columns}
              dataSource={notablePlayers}
              rowKey='id'
              scroll={{ x: 'max-content' }}
              pagination={{
                hideOnSinglePage: true,
                onShowSizeChange: (_current, size) => {
                  setPageSize(size)
                },
                pageSize,
                placement: ['bottomCenter'],
                showSizeChanger: true,
              }}
              bordered
            />
          )}
        </Card>
      </ErrorBoundary>

      <Modal
        title={isEditMode ? 'Edit Notable Player' : 'Add Notable Player'}
        open={isModalOpen}
        onCancel={() => {
          setIsModalOpen(false)
        }}
        footer={null}
        destroyOnHidden
      >
        <Form
          form={form}
          layout='vertical'
          onFinish={(values) => {
            void handleSubmit(values)
          }}
          className='mt-4'
          initialValues={{
            fantasy_role: 0,
            is_pro: false,
          }}
        >
          <PlayerFields isEditMode={isEditMode} />
          <div className='flex justify-end gap-4 pt-4'>
            <Button
              onClick={() => {
                setIsModalOpen(false)
              }}
            >
              Cancel
            </Button>
            <Button type='primary' htmlType='submit' loading={isLoading}>
              {isEditMode ? 'Update Player' : 'Add Player'}
            </Button>
          </div>
        </Form>
      </Modal>
    </>
  )
}

NotablePlayersPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/notable-players',
        description: 'Manage notable players for your Dota 2 streams.',
        noindex: true,
        title: 'Notable Players | Dotabod Dashboard',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess()

export default NotablePlayersPage
