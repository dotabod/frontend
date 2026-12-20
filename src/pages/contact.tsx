import { MessageOutlined } from '@ant-design/icons'
import { Button, Form, Input, message } from 'antd'
import axios, { isAxiosError } from 'axios'
import { useSession } from 'next-auth/react'
import { useRef, useState } from 'react'

import HomepageShell from '@/components/Homepage/homepage-shell'
import { Card } from '@/ui/card'

interface ContactFormValues {
  email: string
  message: string
}

const CONTACT_ENDPOINT =
  'https://api.hsforms.com/submissions/v3/integration/submit/39771134/a394f067-5026-42bd-8e2d-c556ffd6499f'

const LiveChatButton = () => {
  const chatOpen = useRef(false)

  const toggleChat = () => {
    const widget = window.HubSpotConversations?.widget
    if (!widget) {
      chatOpen.current = false
      message.error(
        'Chat support is unavailable at the moment. It might be blocked by your browser or extensions.',
      )
      return
    }

    try {
      if (chatOpen.current) {
        widget.close()
        chatOpen.current = false
      } else {
        // load handles a lazy widget, open handles an already loaded one.
        widget.load({ widgetOpen: true })
        widget.open()
        chatOpen.current = true
      }
    } catch {
      try {
        widget.open()
        chatOpen.current = true
      } catch {
        chatOpen.current = false
        message.error('Could not open chat support.')
      }
    }
  }

  return (
    <Button icon={<MessageOutlined />} onClick={toggleChat} type='default' size='large'>
      Live chat
    </Button>
  )
}

const ContactForm = () => {
  const [form] = Form.useForm<ContactFormValues>()
  const [submitting, setSubmitting] = useState(false)
  const { data: session } = useSession()
  const email = session?.user.email ?? ''

  const handleSubmit = async (values: ContactFormValues) => {
    setSubmitting(true)
    try {
      await axios.post(CONTACT_ENDPOINT, {
        context: { pageName: 'Dotabod Contact Us', pageUri: window.location.href },
        fields: [
          { name: 'email', value: values.email },
          { name: 'TICKET.subject', value: 'Contact Us' },
          { name: 'TICKET.content', value: values.message },
        ],
      })
      message.success("Message sent. We'll reply soon.")
      form.resetFields()
    } catch (error) {
      message.error('Could not send your message. Try again later.')
      if (isAxiosError(error) && error.message.includes('Network Error')) {
        message.warning(
          'This might be due to network issues or ad blockers preventing the submission.',
        )
      }
    }
    setSubmitting(false)
  }

  return (
    <Form
      form={form}
      layout='vertical'
      onFinish={(values) => {
        void handleSubmit(values)
      }}
      className='flex flex-col gap-4'
      requiredMark={false}
    >
      <Form.Item
        key={email}
        name='email'
        initialValue={email}
        preserve={false}
        label={<span className='text-gray-200'>Email</span>}
        rules={[
          { message: 'Please enter your email address', required: true },
          { message: 'Please enter a valid email address', type: 'email' },
        ]}
      >
        <Input placeholder='your.email@example.com' type='email' size='large' />
      </Form.Item>
      <Form.Item
        name='message'
        label={<span className='text-gray-200'>Message</span>}
        rules={[
          {
            message: 'Enter a message.',
            required: true,
          },
          {
            message: 'Add more detail (at least 80 characters).',
            min: 80,
          },
          {
            message: 'Message must contain at least 2 words',
            pattern: /\S\s+\S/u,
          },
        ]}
      >
        <Input.TextArea rows={5} size='large' />
      </Form.Item>

      <Form.Item>
        <div className='flex flex-wrap items-center justify-center gap-3 sm:justify-start'>
          <Button type='primary' htmlType='submit' loading={submitting} size='large'>
            Send message
          </Button>
          <LiveChatButton />
        </div>
      </Form.Item>
    </Form>
  )
}

const ContactPage = () => (
  <HomepageShell
    seo={{
      canonicalUrl: 'https://dotabod.com/contact',
      description: 'Get in touch with the Dotabod team. Send us your questions or feedback.',
      noindex: false,
      title: 'Contact Us | Dotabod',
    }}
  >
    <div className='container mx-auto px-4 py-8 md:py-16'>
      <div className='mx-auto max-w-2xl'>
        <h1 className='mb-8 text-center text-3xl font-bold text-white'>Contact us</h1>
        <Card className='border border-gray-600 bg-gray-700 p-6 md:p-8'>
          <ContactForm />
        </Card>
      </div>
    </div>
  </HomepageShell>
)

export default ContactPage
