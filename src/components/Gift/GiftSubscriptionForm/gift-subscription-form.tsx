import { Alert, App, Button, Form, Input, InputNumber } from 'antd'
import { clsx } from 'clsx'
import { detect } from 'curse-filter'
import { motion, useReducedMotion } from 'framer-motion'
import {
  GiftIcon,
  InfinityIcon,
  ReceiptTextIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { z } from 'zod'

import { plans } from '@/components/Billing/billing-plans'
import { Container } from '@/components/container'
import { ProfileIdentity } from '@/components/profile-section-nav'
import { createGiftCheckoutSession } from '@/lib/gift-subscription'
import { getSafeStripeCheckoutUrl } from '@/lib/stripe/checkout-redirect'
import { Card } from '@/ui/card'
import { SUBSCRIPTION_TIERS } from '@/utils/subscription'

import { GiftPreview } from './gift-preview'

// Define the form values type
interface GiftFormValues {
  recipientUsername: string
  giftSenderName?: string
  giftMessage?: string
}

interface GiftSubscriptionFormProps {
  recipientUsername?: string
  recipientDisplayName?: string
  recipientImage?: string | null
  canceled?: boolean
  loading?: boolean
}

const DURATION_PRESETS = [1, 3, 6, 12]
const TWITCH_USERNAME_PATTERN = /^[a-z0-9_]{1,25}$/u
const twitchUsernameSchema = z.string().regex(TWITCH_USERNAME_PATTERN)

const validateCleanGiftText = async (
  value: string | undefined,
  errorMessage: string,
): Promise<void> => {
  await Promise.resolve()
  if (value !== undefined && value.length > 0 && detect(value)) {
    throw new Error(errorMessage)
  }
}

const getValidRecipientUsername = (username: string | undefined): string | null => {
  const parsedUsername = twitchUsernameSchema.safeParse(username)
  return parsedUsername.success ? parsedUsername.data : null
}

const getRecipientDisplayName = (displayName: string | undefined, username: string | null) => {
  const normalizedDisplayName = displayName?.trim()
  return normalizedDisplayName !== undefined && normalizedDisplayName.length > 0
    ? normalizedDisplayName
    : (username ?? 'this streamer')
}

const getRecipientLink = (username: string | null, displayName: string) => {
  if (username === null) {
    return null
  }

  return (
    <Link
      href={`/${encodeURIComponent(username)}`}
      className='text-purple-300! underline-offset-4 transition-colors hover:text-purple-200! hover:underline focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
    >
      {displayName}
    </Link>
  )
}

const PRO_HIGHLIGHTS = [
  'Auto Twitch predictions on every match',
  'Advanced overlays: XL minimap, anti-snipe blockers',
  'Notable players overlay with country flags',
  'Auto Roshan and Aegis timers',
  'OBS scene switcher and Spotify integration',
  'Pro chat commands (!hero, !np, !items, !smurfs)',
]

const HOW_IT_WORKS = [
  {
    body: 'A message in their Twitch chat announces your gift, usually within 1 to 3 minutes of checkout.',
    title: 'They get notified in chat',
  },
  {
    body: "If they've never subscribed, they set up Pro and your credits cover the months you gifted. No charge until those run out.",
    title: 'New to Pro? Credits apply automatically',
  },
  {
    body: 'Existing subscribers keep their plan and your credits extend it, so they get Pro for longer.',
    title: 'Already Pro? The time just stacks',
  },
]

export const GiftSubscriptionForm = ({
  recipientUsername,
  recipientDisplayName,
  recipientImage = null,
  canceled = false,
}: GiftSubscriptionFormProps) => {
  const { message } = App.useApp()
  const [form] = Form.useForm<GiftFormValues>()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [quantity, setQuantity] = useState<number>(1)
  const [formError, setFormError] = useState<string | null>(null)
  const [usernameError, setUsernameError] = useState<string | null>(null)
  const [senderName, setSenderName] = useState<string>('Anonymous')
  const [giftMessage, setGiftMessage] = useState<string>('')

  const reduceMotion = useReducedMotion()
  const fadeUp = (delay: number) => ({
    animate: { opacity: 1, y: 0 },
    initial: reduceMotion ? false : { opacity: 0, y: 14 },
    transition: { delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
  })

  // Pull the live monthly Pro price so the buyer always sees the total.
  const proMonthly = plans.find((p) => p.tier === SUBSCRIPTION_TIERS.PRO)?.price.monthly ?? '$6'
  const currency = /[^0-9.]/u.exec(proMonthly)?.[0] ?? '$'
  const unitPrice = Number(proMonthly.replaceAll(/[^0-9.]/gu, '')) || 6
  const total = unitPrice * quantity
  const formatPrice = (value: number) => `${currency}${value % 1 === 0 ? value : value.toFixed(2)}`

  // Function to check for profanity in text
  const checkForProfanity = (text: string | undefined): boolean => {
    if (!text) {
      return false
    }
    return detect(text)
  }

  // Set the recipient username from props
  useEffect(() => {
    if (recipientUsername) {
      form.setFieldsValue({ recipientUsername })
    }
  }, [recipientUsername, form])

  // Clear username error when username changes
  const handleUsernameChange = () => {
    if (usernameError) {
      setUsernameError(null)
    }
  }

  // Update the sender name when the form field changes
  const handleSenderNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSenderName(e.target.value || 'Anonymous')
  }

  // Update the gift message when the form field changes
  const handleGiftMessageChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setGiftMessage(e.target.value || '')
  }

  const handleSubmit = async (values: GiftFormValues) => {
    try {
      setIsSubmitting(true)
      // Clear any previous errors
      setFormError(null)
      setUsernameError(null)

      const submittedValues = {
        ...values,
        quantity: quantity || 1,
      }

      // Client-side profanity check for immediate feedback
      // Note: We still rely on server-side validation for security
      if (checkForProfanity(submittedValues.giftMessage)) {
        form.setFields([
          {
            errors: ['Your message contains inappropriate language. Please revise it.'],
            name: 'giftMessage',
          },
        ])
        setFormError('Please remove inappropriate language from your message.')
        setIsSubmitting(false)
        return
      }

      if (checkForProfanity(submittedValues.giftSenderName)) {
        form.setFields([
          {
            errors: ['Your name contains inappropriate language. Please revise it.'],
            name: 'giftSenderName',
          },
        ])
        setFormError('Please remove inappropriate language from your name.')
        setIsSubmitting(false)
        return
      }

      const priceId = process.env.NEXT_PUBLIC_STRIPE_CREDIT_PRICE_ID as string

      const result = await createGiftCheckoutSession({
        giftMessage: submittedValues.giftMessage,
        giftSenderName: submittedValues.giftSenderName,
        priceId,
        quantity: submittedValues.quantity,
        recipientUsername: submittedValues.recipientUsername,
      })

      // Check if the result contains an error or message
      if ('error' in result || 'message' in result) {
        const errorText =
          'message' in result
            ? result.message
            : 'error' in result
              ? result.error
              : 'Failed to create gift checkout. Please try again.'

        // Check if the error is about lifetime subscription or recipient not found
        if (
          errorText.includes('lifetime subscription') ||
          errorText.includes('Recipient not found')
        ) {
          // Set error specifically on the username field
          setUsernameError(errorText)
          // Update the form field with error
          form.setFields([
            {
              errors: [errorText],
              name: 'recipientUsername',
            },
          ])
        } else {
          // For other errors, use the general form error
          setFormError(errorText)
        }

        // Also show the toast message
        message.error(errorText)
        return
      }

      const checkoutUrl = getSafeStripeCheckoutUrl(result.url)
      if (checkoutUrl === undefined) {
        const errorText = 'Received an invalid checkout URL. Please try again.'
        setFormError(errorText)
        message.error(errorText)
        return
      }

      window.location.assign(checkoutUrl)
    } catch (error: unknown) {
      console.error('Gift checkout error:', error)
      // Handle any unexpected errors
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to create gift checkout. Please try again.'

      // Set the form error to display in the UI
      setFormError(errorMessage)

      // Also show the toast message
      message.error(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  const validRecipientUsername = getValidRecipientUsername(recipientUsername)
  const displayName = getRecipientDisplayName(recipientDisplayName, validRecipientUsername)
  const recipientLink = getRecipientLink(validRecipientUsername, displayName)

  return (
    <div className='w-full pb-20'>
      {/* Hero */}
      <header className='overflow-hidden border-b border-white/10 bg-[#101321] bg-[radial-gradient(ellipse_at_80%_20%,rgba(120,65,222,0.18),transparent_60%)]'>
        <Container className='py-7 sm:py-10'>
          <motion.div {...fadeUp(0)}>
            {validRecipientUsername !== null && (
              <div className='mb-4'>
                <ProfileIdentity
                  username={validRecipientUsername}
                  displayName={displayName}
                  image={recipientImage}
                />
              </div>
            )}
            <h1 className='text-3xl leading-tight font-semibold tracking-tight text-balance wrap-anywhere text-white sm:text-4xl'>
              {recipientLink ? <>Gift Dotabod Pro to {recipientLink}</> : 'Gift Dotabod Pro'}
            </h1>
            <p className='mt-2 max-w-2xl text-base leading-6 text-pretty text-gray-300'>
              Includes auto predictions, advanced overlays, and every Pro command.
            </p>
            <ul className='mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-gray-300'>
              <li className='flex items-center gap-1.5'>
                <ReceiptTextIcon className='h-4 w-4 text-gray-400' aria-hidden />
                {formatPrice(unitPrice)} per month
              </li>
              <li className='flex items-center gap-1.5'>
                <InfinityIcon className='h-4 w-4 text-gray-400' aria-hidden />
                Pay once, no recurring charges
              </li>
              <li className='flex items-center gap-1.5'>
                <ShieldCheckIcon className='h-4 w-4 text-gray-400' aria-hidden />
                Secure checkout via Stripe
              </li>
            </ul>
          </motion.div>
        </Container>
      </header>

      <Container className='pt-7 sm:pt-9'>
        {canceled && (
          <Alert
            message='Payment canceled'
            description="Your gift checkout was canceled. Nothing was charged. Pick up where you left off whenever you're ready."
            type='info'
            showIcon
            className='mb-6'
          />
        )}

        {/* Form + live preview */}
        <div className='grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-8'>
          <motion.div {...fadeUp(0.08)} className='min-w-0'>
            <Card className='rounded-2xl! border-white/10! bg-[#151927]! shadow-none!'>
              <Form
                form={form}
                layout='vertical'
                onFinish={handleSubmit}
                requiredMark={false}
                initialValues={{ recipientUsername: recipientUsername ?? '' }}
              >
                {/* Duration */}
                <div className='mb-6'>
                  <span className='block text-sm font-medium text-gray-200'>Gift duration</span>
                  <div className='mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4'>
                    {DURATION_PRESETS.map((months) => {
                      const selected = quantity === months
                      return (
                        <button
                          key={months}
                          type='button'
                          aria-pressed={selected}
                          onClick={() => {
                            setQuantity(months)
                          }}
                          className={clsx(
                            'min-h-11 cursor-pointer rounded-xl border px-2 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400',
                            selected
                              ? 'border-purple-500 bg-purple-500/15 text-purple-200'
                              : 'border-white/10 bg-[#0d101a] text-gray-300 hover:border-white/25 hover:text-white',
                          )}
                        >
                          {months} {months === 1 ? 'month' : 'months'}
                        </button>
                      )
                    })}
                    <div className='col-span-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0d101a] px-3 py-2'>
                      <span className='text-sm text-gray-300'>Custom duration in months</span>
                      <InputNumber
                        min={1}
                        max={100}
                        value={quantity}
                        onChange={(value) => {
                          setQuantity(Number(value) || 1)
                        }}
                        controls={false}
                        size='small'
                        style={{ width: 56 }}
                        aria-label='Custom number of months'
                      />
                    </div>
                  </div>
                </div>

                <Form.Item
                  name='recipientUsername'
                  label="Recipient's Twitch username"
                  rules={[{ message: "Please enter the recipient's username", required: true }]}
                  validateStatus={usernameError ? 'error' : undefined}
                  help={usernameError}
                >
                  <Input
                    disabled={Boolean(recipientUsername)}
                    onChange={handleUsernameChange}
                    className='w-full'
                  />
                </Form.Item>

                <Form.Item
                  name='giftSenderName'
                  label='Your name (optional)'
                  tooltip='Shown to the recipient. Leave blank to gift anonymously.'
                  rules={[
                    {
                      validator: async (_, value: string | undefined) => {
                        await validateCleanGiftText(
                          value,
                          'Please remove inappropriate language from your name',
                        )
                      },
                    },
                  ]}
                >
                  <Input onChange={handleSenderNameChange} className='w-full' />
                </Form.Item>

                <Form.Item
                  name='giftMessage'
                  label='Gift message (optional)'
                  rules={[
                    {
                      validator: async (_, value: string | undefined) => {
                        await validateCleanGiftText(
                          value,
                          'Please remove inappropriate language from your message',
                        )
                      },
                    },
                  ]}
                >
                  <Input.TextArea
                    placeholder='Add a personal message'
                    rows={3}
                    maxLength={200}
                    showCount
                    onChange={handleGiftMessageChange}
                    className='w-full'
                  />
                </Form.Item>

                {formError && (
                  <div role='alert' className='mb-4 text-sm text-red-300'>
                    {formError}
                  </div>
                )}

                {/* Price summary */}
                <div className='rounded-xl border border-white/10 bg-[#0d101a] p-4'>
                  <div className='flex items-center justify-between text-sm text-gray-300'>
                    <span>
                      {quantity} {quantity === 1 ? 'month' : 'months'} of Pro
                    </span>
                    <span className='text-gray-400'>
                      {formatPrice(unitPrice)} × {quantity}
                    </span>
                  </div>
                  <div className='mt-3 flex items-center justify-between border-t border-white/10 pt-3'>
                    <span className='text-sm font-medium text-gray-200'>Total, billed once</span>
                    <span className='text-xl font-semibold text-gray-100 tabular-nums'>
                      {formatPrice(total)}
                    </span>
                  </div>
                </div>

                <Button
                  type='primary'
                  htmlType='submit'
                  loading={isSubmitting}
                  size='large'
                  block
                  disabled={isSubmitting || Boolean(usernameError)}
                  className='mt-4 min-h-12 rounded-xl! font-semibold! enabled:bg-[#7841de]! enabled:hover:bg-[#6832c9]!'
                  icon={<GiftIcon className='h-4 w-4' />}
                >
                  Continue to payment · {formatPrice(total)}
                </Button>
              </Form>
            </Card>
          </motion.div>

          <motion.div {...fadeUp(0.16)} className='min-w-0 space-y-5'>
            <GiftPreview senderName={senderName} giftMessage={giftMessage} />
            <Card className='rounded-2xl! border-white/10! bg-[#151927]! shadow-none!'>
              <div className='flex items-center gap-2'>
                <SparklesIcon className='h-5 w-5 text-purple-300' aria-hidden />
                <h2 className='text-lg font-semibold tracking-tight text-gray-100'>
                  What you&apos;re unlocking
                </h2>
              </div>
              <ul className='mt-4 space-y-2.5'>
                {PRO_HIGHLIGHTS.map((feature) => (
                  <li key={feature} className='flex items-start gap-2.5 text-sm text-gray-300'>
                    <span
                      aria-hidden
                      className='mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-purple-400'
                    />
                    {feature}
                  </li>
                ))}
              </ul>
              <p className='mt-4 text-xs text-gray-400'>
                Gift credits apply to monthly Pro, not to lifetime purchases.
              </p>
            </Card>

            <Card className='rounded-2xl! border-white/10! bg-[#151927]! shadow-none!'>
              <div className='flex items-center gap-2'>
                <GiftIcon className='h-5 w-5 text-purple-300' aria-hidden />
                <h2 className='text-lg font-semibold tracking-tight text-gray-100'>How it works</h2>
              </div>
              <ol className='mt-4 space-y-4'>
                {HOW_IT_WORKS.map((step, index) => (
                  <li key={step.title} className='flex items-start gap-3'>
                    <span className='mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-500/15 text-xs font-semibold text-purple-200'>
                      {index + 1}
                    </span>
                    <div>
                      <p className='text-sm font-medium text-gray-200'>{step.title}</p>
                      <p className='mt-0.5 text-sm text-gray-400'>{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </motion.div>
        </div>
      </Container>
    </div>
  )
}
