import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import type { ScheduledMessage } from '@prisma/client'
import type { TabsProps } from 'antd'
import {
  Button,
  DatePicker,
  Form,
  Input,
  Modal,
  message,
  Progress,
  Space,
  Table,
  Tabs,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import axios from 'axios'
import dayjs from 'dayjs'
import { useSession } from 'next-auth/react'
import { useState } from 'react'
import useSWR from 'swr'

import DashboardShell from '@/components/Dashboard/dashboard-shell'
import Header from '@/components/Dashboard/header'
import UserSelector from '@/components/Dashboard/user-selector'
import { fetcher } from '@/lib/fetcher'
import { reportActionError } from '@/lib/report-error'
import { requireDashboardAccess } from '@/lib/server/dashboard-access'
import { Card } from '@/ui/card'

interface FormValues {
  message: string
  scheduledDate?: dayjs.Dayjs
  userId?: string
}

type MessageRow = ScheduledMessage & {
  deliveryStats?: {
    delivered: number
    pending: number
    cancelled: number
    totalTargetUsers: number
    deliveredPercent: number
    pendingPercent: number
    cancelledPercent: number
  }
}

const AdminPage = () => {
  const { data: session, status } = useSession()
  const isAdmin = status === 'authenticated' && session.user.role?.includes('admin') === true
  const {
    data: messages = [],
    mutate: fetchMessages,
    isLoading,
  } = useSWR<MessageRow[]>(isAdmin ? '/api/admin/scheduled-messages' : null, fetcher, {
    onError: () => {
      message.error('Failed to fetch scheduled messages')
    },
  })
  const [form] = Form.useForm<FormValues>()
  const [editingMessage, setEditingMessage] = useState<ScheduledMessage | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!isAdmin) {
    return null
  }

  const handleSubmit = async (values: FormValues, editing?: ScheduledMessage) => {
    setSubmitting(true)
    const isForAllUsers = (values.userId ?? '') === ''
    try {
      const payload = {
        isForAllUsers,
        message: values.message,
        sendAt: (values.scheduledDate ?? dayjs()).toISOString(),
        userId: isForAllUsers ? undefined : values.userId,
      }
      if (editing) {
        await axios.put(`/api/admin/scheduled-messages/${editing.id}`, payload)
        message.success('Message updated')
        setEditingMessage(null)
      } else {
        await axios.post('/api/admin/scheduled-messages', payload)
        message.success('Message scheduled')
        form.resetFields()
      }
      void fetchMessages()
    } catch (error) {
      reportActionError('Could not save the scheduled message', error)
      message.error(editing ? 'Failed to update message' : 'Failed to schedule message')
    }
    setSubmitting(false)
  }

  const handleCloseDialog = () => {
    setEditingMessage(null)
  }

  const handleDelete = (id: string) => {
    Modal.confirm({
      onOk: async () => {
        try {
          await fetch(`/api/admin/scheduled-messages/${id}`, {
            method: 'DELETE',
          })
          void fetchMessages()
        } catch (error) {
          reportActionError('Could not delete the scheduled message', error)
        }
      },
      title: 'Are you sure you want to delete this scheduled message?',
    })
  }

  const columns: ColumnsType<MessageRow> = [
    {
      dataIndex: 'id',
      ellipsis: { showTitle: false },
      key: 'id',
      render: (text: string) => (
        <Typography.Text ellipsis={{ tooltip: text }}>{text}</Typography.Text>
      ),
      title: 'ID',
    },
    {
      dataIndex: 'message',
      ellipsis: { showTitle: false },
      key: 'message',
      render: (text: string) => (
        <Typography.Text ellipsis={{ tooltip: text }}>{text}</Typography.Text>
      ),
      title: 'Message',
    },
    {
      dataIndex: 'sendAt',
      key: 'sendAt',
      render: (text: string | null) =>
        text === null ? 'When online' : dayjs(text).format('YYYY-MM-DD HH:mm:ss'),
      title: 'Send At',
    },
    {
      key: 'recipient',
      render: (_, record) => (record.isForAllUsers ? 'All Users' : (record.userId ?? 'Unknown')),
      title: 'Recipient',
    },
    {
      dataIndex: 'status',
      key: 'status',
      title: 'Status',
    },
    {
      key: 'deliveryStats',
      render: (_, record) => {
        const stats = record.deliveryStats
        if (!stats) {
          return 'N/A'
        }

        return (
          <Space orientation='vertical' style={{ width: '100%' }}>
            <Tooltip title={`Delivered: ${stats.delivered}/${stats.totalTargetUsers}`}>
              <Progress
                percent={stats.deliveredPercent}
                size='small'
                status='success'
                showInfo={false}
              />
            </Tooltip>
            <Space>
              <Typography.Text>{stats.deliveredPercent}% delivered</Typography.Text>
              <Tooltip title={`Pending: ${stats.pending}/${stats.totalTargetUsers}`}>
                <Typography.Text type='warning'>{stats.pendingPercent}% pending</Typography.Text>
              </Tooltip>
              <Tooltip title={`Cancelled: ${stats.cancelled}/${stats.totalTargetUsers}`}>
                <Typography.Text type='danger'>{stats.cancelledPercent}% cancelled</Typography.Text>
              </Tooltip>
            </Space>
          </Space>
        )
      },
      title: 'Delivery Status',
    },
    {
      key: 'actions',
      render: (_, record) => (
        <Space>
          <Button
            icon={<EditOutlined />}
            onClick={() => {
              setEditingMessage(record)
            }}
            disabled={record.status === 'DELIVERED'}
            type='text'
          />
          <Button
            icon={<DeleteOutlined />}
            onClick={() => {
              handleDelete(record.id)
            }}
            type='text'
            danger
          />
        </Space>
      ),
      title: 'Actions',
    },
  ]

  const items: TabsProps['items'] = [
    {
      children: (
        <Card>
          <Form
            form={form}
            layout='vertical'
            onFinish={(values) => {
              void handleSubmit(values)
            }}
          >
            <Form.Item
              name='message'
              label='Message'
              rules={[{ message: 'Please enter a message', required: true }]}
            >
              <Input.TextArea rows={4} />
            </Form.Item>

            <Form.Item name='userId' label='Recipient' tooltip='Leave blank to send to all users.'>
              <UserSelector placeholder='Search for a user' />
            </Form.Item>

            <Form.Item name='scheduledDate' label='Send at' initialValue={dayjs()}>
              <DatePicker showTime format='YYYY-MM-DD HH:mm:ss' />
            </Form.Item>

            <Form.Item>
              <Button type='primary' htmlType='submit' loading={submitting} block>
                Schedule Message
              </Button>
            </Form.Item>
          </Form>
        </Card>
      ),
      key: 'create',
      label: 'Create message',
    },
    {
      children: (
        <Card>
          <Table
            dataSource={messages}
            loading={isLoading}
            columns={columns}
            rowKey='id'
            scroll={{ x: 'max-content' }}
            pagination={{ pageSize: 10 }}
          />

          <Modal
            title='Edit Scheduled Message'
            destroyOnHidden
            open={Boolean(editingMessage)}
            onCancel={handleCloseDialog}
            footer={null}
            width={700}
          >
            {editingMessage && (
              <Form<FormValues>
                key={editingMessage.id}
                layout='vertical'
                onFinish={(values) => {
                  void handleSubmit(values, editingMessage)
                }}
                initialValues={{
                  message: editingMessage.message,
                  scheduledDate: dayjs(editingMessage.sendAt ?? undefined),
                  userId: editingMessage.userId ?? '',
                }}
              >
                <Form.Item
                  name='message'
                  label='Message'
                  rules={[{ message: 'Please enter a message', required: true }]}
                >
                  <Input.TextArea rows={4} />
                </Form.Item>

                <Form.Item
                  name='userId'
                  label='Recipient'
                  tooltip='Leave blank to send to all users.'
                >
                  <UserSelector placeholder='Search for a user' />
                </Form.Item>

                <Form.Item name='scheduledDate' label='Send at'>
                  <DatePicker showTime format='YYYY-MM-DD HH:mm:ss' />
                </Form.Item>

                <Form.Item>
                  <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Button onClick={handleCloseDialog}>Cancel</Button>
                    <Button type='primary' htmlType='submit' loading={submitting}>
                      Update
                    </Button>
                  </Space>
                </Form.Item>
              </Form>
            )}
          </Modal>
        </Card>
      ),
      key: 'history',
      label: 'Message history',
    },
  ]

  return (
    <div className='space-y-5'>
      <Header title='Scheduled messages' />

      <Tabs defaultActiveKey='create' items={items} />
    </div>
  )
}

AdminPage.getLayout = function getLayout(page: React.ReactElement) {
  return (
    <DashboardShell
      seo={{
        canonicalUrl: 'https://dotabod.com/dashboard/admin',
        description: 'Manage scheduled messages for Dotabod users.',
        noindex: true,
        title: 'Admin Panel | Dotabod Dashboard',
      }}
    >
      {page}
    </DashboardShell>
  )
}

export const getServerSideProps = requireDashboardAccess({ requireAdmin: true })

export default AdminPage
