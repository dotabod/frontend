import confetti from 'canvas-confetti'
import { domAnimation, LazyMotion, m, useReducedMotion } from 'framer-motion'
import { ArrowRightIcon, CheckIcon, ClockIcon, GiftIcon } from 'lucide-react'
import type { GetServerSideProps } from 'next'
import Link from 'next/link'
import type { ReactElement } from 'react'
import { useEffect } from 'react'

import { Container } from '@/components/container'
import HomepageShell from '@/components/Homepage/homepage-shell'
import TwitchChat from '@/components/twitch-chat'
import { reportError } from '@/lib/report-error'
import { stripe } from '@/lib/stripe-server'
import type { NextPageWithLayout } from '@/pages/_app'
import { Card } from '@/ui/card'

const NEXT_STEPS = [
  "New to Pro? They set up a subscription and your credits cover the gifted months, so they aren't charged until those run out.",
  'Already a Pro subscriber? Your credits stack onto their account and extend how long they keep Pro.',
]

interface GiftSuccessProps {
  recipient: string
  senderName: string
  quantity: number
  giftMessage: string
}

const startConfetti = () => {
  const end = Date.now() + 3000
  const colors = ['#a855f7', '#c084fc', '#7c3aed']
  let frameId: number
  const frame = () => {
    void confetti({ angle: 60, colors, origin: { x: 0 }, particleCount: 2, spread: 55 })
    void confetti({ angle: 120, colors, origin: { x: 1 }, particleCount: 2, spread: 55 })
    if (Date.now() < end) {
      frameId = requestAnimationFrame(frame)
    }
  }
  frameId = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(frameId)
  }
}

const GiftSuccessPage: NextPageWithLayout<GiftSuccessProps> = ({
  recipient,
  senderName: formattedSenderName,
  quantity: parsedQuantity,
  giftMessage: formattedGiftMessage,
}) => {
  const reduceMotion = useReducedMotion()

  const fadeUp = (delay: number) => ({
    animate: { opacity: 1, y: 0 },
    initial: reduceMotion === true ? false : { opacity: 0, y: 14 },
    transition: { delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
  })

  useEffect(() => (reduceMotion === true ? undefined : startConfetti()), [reduceMotion])

  // Create gift message preview for Twitch chat
  const giftChatMessage =
    formattedSenderName === 'Anonymous' ? (
      <span>A gift sub for Dotabod Pro was just gifted anonymously!</span>
    ) : (
      <span>
        A gift sub for Dotabod Pro was just gifted by{' '}
        <span className='font-semibold text-purple-300'>{formattedSenderName}</span>!
      </span>
    )

  return (
    <div className='w-full pb-20'>
      <header className='overflow-hidden border-b border-white/10 bg-[#101321] bg-[radial-gradient(ellipse_at_50%_0%,rgba(120,65,222,0.22),transparent_65%)]'>
        <Container className='py-9 text-center sm:py-12'>
          <m.div {...fadeUp(0)}>
            <div className='mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-purple-500/15 ring-1 ring-purple-500/30'>
              <CheckIcon className='h-8 w-8 text-purple-300' aria-hidden />
            </div>
            <h1 className='mt-5 text-3xl font-semibold tracking-tight text-balance wrap-anywhere text-white sm:text-4xl'>
              Your gift is on its way
            </h1>
            <p className='mx-auto mt-4 max-w-lg text-base leading-6 text-pretty text-gray-300'>
              {recipient ? (
                <>
                  You gifted <span className='font-medium text-gray-100'>{parsedQuantity}</span>{' '}
                  {parsedQuantity === 1 ? 'month' : 'months'} of Dotabod Pro to{' '}
                  <span className='font-medium text-gray-100'>{recipient}</span>. They&apos;ll be
                  notified shortly.
                </>
              ) : (
                <>
                  You gifted {parsedQuantity} {parsedQuantity === 1 ? 'month' : 'months'} of Dotabod
                  Pro. The recipient will be notified shortly.
                </>
              )}
            </p>
          </m.div>
        </Container>
      </header>

      <Container className='pt-8 sm:pt-10'>
        <div className='mx-auto max-w-3xl'>
          <m.div {...fadeUp(0.08)} className='grid grid-cols-1 gap-6 md:grid-cols-2'>
            <Card className='rounded-2xl! border-white/10! bg-[#151927]! shadow-none!'>
              <div className='flex items-center gap-2'>
                <GiftIcon className='h-5 w-5 text-purple-300' aria-hidden />
                <h2 className='text-lg font-semibold tracking-tight text-gray-100'>Gift details</h2>
              </div>
              <dl className='mt-4 space-y-3 text-sm'>
                <div className='flex justify-between gap-3'>
                  <dt className='shrink-0 text-gray-400'>Recipient</dt>
                  <dd className='min-w-0 text-end wrap-anywhere text-gray-200'>
                    {recipient || 'Not specified'}
                  </dd>
                </div>
                <div className='flex justify-between gap-3'>
                  <dt className='shrink-0 text-gray-400'>From</dt>
                  <dd className='min-w-0 text-end wrap-anywhere text-gray-200'>
                    {formattedSenderName}
                  </dd>
                </div>
                <div className='flex justify-between gap-3'>
                  <dt className='shrink-0 text-gray-400'>Duration</dt>
                  <dd className='min-w-0 text-end wrap-anywhere text-gray-200'>
                    {parsedQuantity} {parsedQuantity === 1 ? 'month' : 'months'} of Pro
                  </dd>
                </div>
                {formattedGiftMessage && (
                  <div className='flex justify-between gap-3'>
                    <dt className='shrink-0 text-gray-400'>Message</dt>
                    <dd className='min-w-0 text-end wrap-anywhere text-gray-300 italic'>
                      &quot;{formattedGiftMessage}&quot;
                    </dd>
                  </div>
                )}
              </dl>
            </Card>

            <Card className='rounded-2xl! border-white/10! bg-[#151927]! shadow-none!'>
              <div className='flex items-center gap-2'>
                <ClockIcon className='h-5 w-5 text-amber-300' aria-hidden />
                <h2 className='text-lg font-semibold tracking-tight text-gray-100'>Good to know</h2>
              </div>
              <div className='mt-4 space-y-3 text-sm text-gray-400'>
                <p>
                  The notification can take{' '}
                  <span className='font-medium text-gray-200'>1 to 3 minutes</span> to reach the
                  recipient&apos;s Twitch chat.
                </p>
                <p>
                  If they&apos;re live right now, it&apos;ll appear in their Twitch chat shortly.
                </p>
              </div>
            </Card>
          </m.div>

          <m.div {...fadeUp(0.16)} className='mt-6'>
            <Card className='rounded-2xl! border-white/10! bg-[#151927]! shadow-none!'>
              <h2 className='text-lg font-semibold tracking-tight text-gray-100'>
                How it&apos;ll appear
              </h2>
              <div className='mt-4'>
                <span className='mb-2 block text-xs font-medium tracking-[0.2em] text-gray-400 uppercase'>
                  Twitch chat
                </span>
                <TwitchChat
                  className='max-w-none rounded-xl border-white/10! bg-[#0d101a] px-3.5 py-3'
                  responses={[giftChatMessage]}
                />
              </div>
            </Card>
          </m.div>

          <m.div {...fadeUp(0.24)} className='mt-6'>
            <Card className='rounded-2xl! border-white/10! bg-[#151927]! shadow-none!'>
              <h2 className='text-lg font-semibold tracking-tight text-gray-100'>
                How credits apply
              </h2>
              <ol className='mt-4 space-y-3'>
                {NEXT_STEPS.map((step, index) => (
                  <li key={step} className='flex items-start gap-3 text-sm text-gray-300'>
                    <span className='mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-500/15 text-xs font-semibold text-purple-200'>
                      {index + 1}
                    </span>
                    <span className='text-gray-400'>{step}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </m.div>

          <m.div {...fadeUp(0.32)} className='mt-8 flex flex-col justify-center gap-3 sm:flex-row'>
            <Link
              href='/gift'
              className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#151927] px-5 py-2.5 text-sm font-medium text-gray-200! transition-colors duration-200 hover:border-white/25 hover:bg-white/5 hover:text-white! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
            >
              <GiftIcon className='h-4 w-4' aria-hidden />
              Send another gift
            </Link>
            <Link
              href='/'
              className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#7841de]! px-5 py-2.5 text-sm font-semibold text-white! transition-colors duration-200 hover:bg-[#6832c9]! focus-visible:outline-2! focus-visible:outline-offset-2 focus-visible:outline-purple-400'
            >
              Back to Dotabod
              <ArrowRightIcon className='h-4 w-4' aria-hidden />
            </Link>
          </m.div>
        </div>
      </Container>
    </div>
  )
}

GiftSuccessPage.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      streamerPage
      seo={{
        canonicalUrl: 'https://dotabod.com/gift-success',
        description: 'Your gift has been sent successfully.',
        noindex: true,
        title: 'Gift Sent Successfully | Dotabod',
      }}
    >
      <LazyMotion features={domAnimation}>{page}</LazyMotion>
    </HomepageShell>
  )
}

const giftMonths = (lineItem: number | null | undefined, metadata?: string) => {
  const months = lineItem ?? Number(metadata)
  return Number.isSafeInteger(months) && months > 0 ? months : 1
}

export const getServerSideProps: GetServerSideProps<GiftSuccessProps> = async ({ query }) => {
  const fallback: GiftSuccessProps = {
    giftMessage: '',
    quantity: 1,
    recipient: '',
    senderName: 'Anonymous',
  }

  const { session_id: sessionId } = query
  if (sessionId === undefined || Array.isArray(sessionId) || sessionId === '') {
    return { props: fallback }
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['line_items'],
    })

    if (session.metadata?.isGift !== 'true') {
      return { props: fallback }
    }

    // Prefer the real purchased quantity from the line item, since Stripe's
    // adjustable quantity lets the buyer change it during checkout.
    const quantity = giftMonths(
      session.line_items?.data[0]?.quantity,
      session.metadata.giftQuantity,
    )

    return {
      props: {
        giftMessage: session.metadata.giftMessage || '',
        quantity,
        recipient:
          session.metadata.recipientDisplayName || session.metadata.recipientUsername || '',
        senderName: session.metadata.giftSenderName || 'Anonymous',
      },
    }
  } catch (error) {
    reportError('Could not load the gift confirmation', error)
    return { props: fallback }
  }
}

export default GiftSuccessPage
