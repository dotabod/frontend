import { ArrowRight, MessageSquareText, MousePointer2, Radio, Terminal } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import useSWR from 'swr'

import { Container } from '@/components/container'
import { fetcher } from '@/lib/fetcher'
import { useTrack } from '@/lib/track'

const defaultAvatar = '/images/hero/default.png'

const examples = [
  { command: '!mmr', reply: '2,720 MMR · Archon 3 · 2 wins to Archon 4' },
  { command: '!wl', reply: 'Ranked 4 W - 2 L | +60 MMR · This stream' },
  { command: '!ranked', reply: 'Yes, this game is ranked.' },
]

const ChatPreview = () => {
  const [selected, setSelected] = useState(examples[0])

  return (
    <div className='relative mx-auto w-full max-w-[26rem] rounded-2xl border border-white/20 bg-gray-950/85 text-sm text-white shadow-2xl shadow-black/50 backdrop-blur-xl'>
      <div className='flex items-center gap-2.5 border-b border-white/10 px-4 py-3 font-semibold sm:px-5'>
        <MessageSquareText className='text-purple-300' size={17} aria-hidden />
        Stream chat
        <span className='ms-auto text-xs font-medium text-gray-400'>Command preview</span>
      </div>
      <div
        aria-live='polite'
        aria-atomic='true'
        className='flex min-h-25 flex-col gap-2 px-4 py-4 leading-5 sm:min-h-20 sm:px-5'
      >
        <p className='m-0!'>
          <strong className='font-semibold text-teal-300'>mid_or_feed</strong>{' '}
          <span className='font-mono'>{selected.command}</span>
        </p>
        <p className='m-0! text-gray-100'>
          <strong className='font-semibold text-purple-300'>Dotabod</strong> {selected.reply}
        </p>
      </div>
      <div className='flex items-center gap-2 rounded-b-2xl border-t border-white/10 bg-white/3 px-3 py-3 sm:px-5'>
        <span className='me-auto flex items-center gap-1.5 text-xs font-medium text-gray-300'>
          <MousePointer2 size={14} aria-hidden className='hidden min-[380px]:block' />
          Try one
        </span>
        {examples.map((example) => (
          <button
            type='button'
            key={example.command}
            aria-pressed={example === selected}
            onClick={() => {
              setSelected(example)
            }}
            className='min-h-9 cursor-pointer rounded-lg border border-white/10 bg-white/5 px-2 font-mono text-xs font-medium text-gray-200 transition-colors hover:bg-white/15 focus-visible:outline-purple-300 aria-pressed:border-purple-400/60 aria-pressed:bg-purple-500/20 aria-pressed:text-purple-200 sm:px-3 sm:text-sm'
          >
            {example.command}
          </button>
        ))}
      </div>
    </div>
  )
}

export const Hero = () => {
  const session = useSession()
  const { data, error, isLoading } = useSWR<
    { topLive: { name: string; image: string | null }[] },
    Error
  >(
    '/api/featured-users',
    fetcher,
    // This list is optional. Back off during outages while keeping automatic recovery.
    { errorRetryInterval: 30_000 },
  )
  const track = useTrack()
  const user = session.data?.user
  const showSkeleton = isLoading && !error
  const streamers = data?.topLive ?? []
  const showProfile =
    user?.name !== undefined &&
    user.name !== null &&
    !streamers.some(({ name }) => name.toLowerCase() === user.name?.toLowerCase())

  return (
    <section id='homepage-hero' className='overflow-hidden bg-gray-950 text-white'>
      <Container>
        <div className='relative grid items-center pt-10 sm:pt-14 lg:grid-cols-2 lg:pt-0'>
          <div className='relative z-10 mx-auto text-center lg:mx-0 lg:py-24 lg:text-start'>
            <h1 className='m-0! text-[clamp(2rem,10.9vw,4.5rem)] leading-[1.04] font-bold! tracking-[-0.058em] text-white lg:text-[clamp(3rem,5.45vw,4.5rem)]'>
              Dota 2 streaming,
              <br />
              <span className='bg-linear-to-r from-purple-200 to-purple-400 bg-clip-text text-transparent'>
                on autopilot.
              </span>
            </h1>
            <p className='mx-auto mt-5! mb-0! max-w-[29rem] text-base leading-relaxed text-balance text-gray-300 sm:mt-6! sm:text-lg lg:mx-0'>
              Dotabod runs Twitch predictions, answers chat commands and updates your MMR overlay
              while you play.
            </p>
            <div className='mt-6 flex flex-wrap items-center justify-center gap-2 sm:mt-8 sm:gap-3 lg:justify-start'>
              <Link
                href='/dashboard'
                prefetch={false}
                className='inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-purple-700! px-3 font-semibold text-white! shadow-[inset_0_1px_0_#ffffff35,0_6px_24px_#6331ee33] transition-colors hover:bg-purple-600! max-[370px]:w-full sm:px-6 sm:text-base'
              >
                {session.status === 'authenticated' ? 'Go to dashboard' : 'Get started free'}
                <ArrowRight size={18} aria-hidden='true' />
              </Link>
              <Link
                href='/arteezy'
                prefetch={false}
                className='inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5! px-3 font-medium text-white! transition-colors hover:bg-white/10! max-[370px]:w-full sm:px-5 sm:text-base'
              >
                <Terminal size={18} aria-hidden='true' /> View commands
              </Link>
            </div>
          </div>
          <div className='relative mt-4 flex items-end pt-44 pb-8 sm:pt-60 lg:mt-0 lg:min-h-[34rem] lg:self-stretch lg:pb-12'>
            <Image
              src='/images/hero/anti-mage.webp'
              alt=''
              priority
              width={1200}
              height={690}
              unoptimized
              className='pointer-events-none absolute top-0 left-1/2 h-full w-auto max-w-none -translate-x-[59%] [mask-image:linear-gradient(transparent,black_14%,black_55%,transparent_98%),linear-gradient(to_right,transparent_8%,black_42%,black_78%,transparent)] [mask-composite:intersect] lg:[mask-image:linear-gradient(black_55%,transparent),linear-gradient(to_right,transparent_15%,black_46%,black_78%,transparent)]'
            />
            <ChatPreview />
          </div>
        </div>
        <div className='relative border-y border-white/10 py-5 sm:flex sm:items-center sm:gap-10 sm:py-6'>
          <div className='flex shrink-0 items-center justify-between gap-2 sm:block'>
            <h2 className='mb-0! flex items-center gap-2 text-base font-semibold! tracking-tight text-white'>
              <Radio className='text-rose-400' size={18} aria-hidden /> Live on Dotabod
            </h2>
            <Link
              href='/streamers'
              prefetch={false}
              onClick={() => {
                track('homepage - browse all streamers')
              }}
              className='inline-flex items-center gap-1.5 text-sm font-medium text-purple-300! hover:underline sm:mt-1'
            >
              All streamers <ArrowRight size={15} aria-hidden='true' />
            </Link>
          </div>
          <ul
            aria-label='Featured streamers'
            aria-busy={showSkeleton}
            className='mt-3! mb-0! flex min-h-19 min-w-0 items-center gap-3 overflow-x-auto py-1 ps-0! sm:mt-0! sm:flex-1 sm:justify-between'
          >
            {showSkeleton
              ? Array.from({ length: 9 }, (_, i) => (
                  <li
                    key={i}
                    className='size-12 shrink-0 rounded-full bg-white/10 motion-safe:animate-pulse'
                  />
                ))
              : streamers.map(({ name, image }) => (
                  <li key={name}>
                    <Link
                      href={`/${name}`}
                      prefetch={false}
                      onClick={() => {
                        track('homepage - top live twitch profile')
                      }}
                      className='group flex w-19 flex-col items-center gap-2 text-xs font-medium text-gray-300! hover:text-white!'
                    >
                      <Image
                        src={image === null || image === '' ? defaultAvatar : image}
                        alt=''
                        width={44}
                        height={44}
                        unoptimized
                        onError={(event) => {
                          if (event.currentTarget.getAttribute('src') !== defaultAvatar) {
                            event.currentTarget.src = defaultAvatar
                          }
                        }}
                        className='size-11 rounded-full object-cover ring-2 ring-purple-400/50 ring-offset-2 ring-offset-gray-950 transition-colors group-hover:ring-purple-300'
                      />
                      <span className='max-w-full truncate'>{name}</span>
                    </Link>
                  </li>
                ))}
            {!showSkeleton && !streamers.length && (
              <li className='self-center text-sm text-gray-400'>
                Browse streamer profiles and their chat commands.
              </li>
            )}
            {showProfile && (
              <li className='self-center'>
                <Link
                  href={`/${user.name}`}
                  prefetch={false}
                  onClick={() => {
                    track('homepage - static twitch profile')
                  }}
                  className='text-sm whitespace-nowrap text-purple-300!'
                >
                  Your profile
                </Link>
              </li>
            )}
          </ul>
        </div>
      </Container>
    </section>
  )
}
