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
import * as Flags from 'mantine-flagpack'
import { useSession } from 'next-auth/react'
import Head from 'next/head'
import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { z } from 'zod'

import CommandDetail from '@/components/Dashboard/command-detail'
import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import ErrorBoundary from '@/components/error-boundary'
import type { NotablePlayer } from '@/lib/db'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import type { NextPageWithLayout } from '@/pages/_app'
import { Card } from '@/ui/card'

const { Text } = Typography

// Form schema for creating/updating a notable player
const notablePlayerSchema = z.object({
  account_id: z.coerce.number().int().positive({ message: 'Account ID must be a positive number' }),
  country_code: z
    .string()
    .length(2, { message: 'Use the 2-letter ISO country code' })
    .optional()
    .or(z.literal('')),
  name: z.string().min(1, { message: 'Name is required' }).max(50),
})

type NotablePlayerFormValues = z.infer<typeof notablePlayerSchema>

const NotablePlayersPage: NextPageWithLayout = () => {
  const { data: session } = useSession()
  const [isLoading, setIsLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [notablePlayers, setNotablePlayers] = useState<NotablePlayer[]>([])
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isEditMode, setIsEditMode] = useState(false)
  const [currentPlayerId, setCurrentPlayerId] = useState<string | null>(null)
  const [form] = Form.useForm()
  const [messageApi, contextHolder] = message.useMessage()
  const [pageSize, setPageSize] = useState(10)

  // Fetch notable players on component mount
  useEffect(() => {
    void fetchNotablePlayers()
  }, [])

  const fetchNotablePlayers = async () => {
    try {
      setLoadFailed(false)
      setIsLoading(true)
      const response = await fetch('/api/notable-players')
      if (!response.ok) {
        throw new Error('Failed to fetch notable players')
      }

      const data = await response.json()
      setNotablePlayers(data)
    } catch (error) {
      console.error('Error fetching notable players:', error)
      setLoadFailed(true)
    } finally {
      setIsLoading(false)
    }
  }

  const handleOpenAddModal = () => {
    form.resetFields()
    setIsEditMode(false)
    setCurrentPlayerId(null)
    setIsModalOpen(true)
  }

  const handleOpenEditModal = (player: NotablePlayer) => {
    form.setFieldsValue({
      account_id: player.account_id,
      country_code: player.country_code ?? '',
      name: player.name,
    })
    setIsEditMode(true)
    setCurrentPlayerId(player.id)
    setIsModalOpen(true)
  }

  const handleSubmit = async (values: NotablePlayerFormValues) => {
    try {
      setIsLoading(true)

      // Validate the values with Zod
      const validatedData = notablePlayerSchema.parse(values)

      if (isEditMode && currentPlayerId) {
        // Update existing player
        const response = await fetch(`/api/notable-players/${currentPlayerId}`, {
          body: JSON.stringify(validatedData),
          headers: { 'Content-Type': 'application/json' },
          method: 'PUT',
        })

        if (!response.ok) {
          throw new Error('Failed to update notable player')
        }
        messageApi.success('Player updated')
      } else {
        // Create new player
        const response = await fetch('/api/notable-players', {
          body: JSON.stringify(validatedData),
          headers: { 'Content-Type': 'application/json' },
          method: 'POST',
        })

        if (!response.ok) {
          const errorData = await response.json()
          if (response.status === 409) {
            messageApi.error('A player with this account ID already exists')
            return
          }
          throw new Error(errorData.error ?? 'Failed to create notable player')
        }
        messageApi.success('Player added')
      }

      setIsModalOpen(false)
      void fetchNotablePlayers()
    } catch (error) {
      if (error instanceof z.ZodError) {
        // Handle Zod validation errors
        for (const issue of error.issues) {
          messageApi.error(`${issue.path.join('.')}: ${issue.message}`)
        }
      } else {
        console.error('Error saving notable player:', error)
        messageApi.error('Failed to save notable player')
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      setIsLoading(true)
      const response = await fetch(`/api/notable-players/${id}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        throw new Error('Failed to delete notable player')
      }

      messageApi.success('Player deleted')
      void fetchNotablePlayers()
    } catch (error) {
      console.error('Error deleting notable player:', error)
      messageApi.error('Failed to delete notable player')
    } finally {
      setIsLoading(false)
    }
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
      render: (text) => {
        const FlagComp = text ? Flags[`${text.toUpperCase()}Flag` as keyof typeof Flags] : null
        return FlagComp ? <FlagComp w={30} radius={2} /> : '-'
      },
      title: 'Country',
    },
    {
      dataIndex: 'addedBy',
      key: 'addedBy',
      render: (text) => {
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
            onConfirm={async () => handleDelete(record.id)}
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
              dataSource={notablePlayers.map((player) => ({ ...player, key: player.id }))}
              scroll={{ x: 'max-content' }}
              pagination={{
                hideOnSinglePage: true,
                onShowSizeChange: (_current, size) => {
                  setPageSize(size)
                },
                pageSize,
                position: ['bottomCenter'],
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
        destroyOnClose
      >
        <Form
          form={form}
          layout='vertical'
          onFinish={handleSubmit}
          className='mt-4'
          initialValues={{
            fantasy_role: 0,
            is_pro: false,
          }}
        >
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
