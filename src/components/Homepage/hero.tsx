import { ArrowRight, MessageSquare, Terminal } from 'lucide-react'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import useSWR from 'swr'

import { Container } from '@/components/container'
import { fetcher } from '@/lib/fetcher'
import { useTrack } from '@/lib/track'

const examples = [
  { command: '!mmr', reply: '2,720 MMR · Archon 3 · 2 wins to Archon 4' },
  { command: '!wl', reply: 'Ranked 4 W - 2 L | +60 MMR · This stream' },
  { command: '!ranked', reply: 'Yes, this game is ranked.' },
]

const ChatPreview = () => {
  const [selected, setSelected] = useState(examples[0])

  return (
    <div className='relative mx-auto w-full max-w-[25rem] rounded-2xl border border-white/20 bg-[#10101c]/95 p-4 text-sm text-gray-100 shadow-2xl sm:p-5'>
      <div className='flex items-center gap-2 font-semibold'>
        <MessageSquare className='text-purple-300' size={18} aria-hidden='true' />
        Stream chat
        <span className='ms-auto text-xs font-normal text-gray-400'>Command preview</span>
      </div>
      <div
        aria-live='polite'
        aria-atomic='true'
        className='my-4 min-h-17 space-y-1.5 leading-5 sm:min-h-12'
      >
        <p>
          <strong className='text-teal-300'>mid_or_feed</strong> {selected.command}
        </p>
        <p>
          <strong className='text-purple-300'>Dotabod</strong> {selected.reply}
        </p>
      </div>
      <div className='flex items-center gap-2 border-t border-white/10 pt-3'>
        <span className='me-auto text-xs text-gray-300'>Try one</span>
        {examples.map((example) => (
          <button
            type='button'
            key={example.command}
            aria-pressed={example === selected}
            onClick={() => {
              setSelected(example)
            }}
            className='cursor-pointer rounded-lg bg-white/5 px-2.5 py-2 font-mono text-xs text-gray-200 transition-colors hover:bg-white/15 aria-pressed:bg-purple-400/20 aria-pressed:text-purple-200 aria-pressed:ring-1 aria-pressed:ring-purple-400/60'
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
  const { data, isLoading } = useSWR<{ topLive: { name: string; image: string }[] }>(
    '/api/featured-users',
    fetcher,
  )
  const track = useTrack()
  const user = session.data?.user
  const streamers = data?.topLive ?? []
  const showProfile =
    user?.name !== undefined &&
    user.name !== null &&
    !streamers.some(({ name }) => name.toLowerCase() === user.name?.toLowerCase())

  return (
    <section id='homepage-hero' className='overflow-hidden bg-[#0d101a] text-white'>
      <Container>
        <div className='relative grid items-center pt-6 sm:pt-12 lg:grid-cols-[1.05fr_1fr] lg:py-0'>
          <div className='relative z-10 mx-auto text-center lg:mx-0 lg:py-20 lg:text-start'>
            <h1 className='text-[clamp(2rem,9.8vw,4.25rem)] leading-[1.06] font-bold! tracking-[-0.04em] text-white lg:text-[clamp(3rem,5vw,4.25rem)]'>
              Dota 2 streaming,
              <br />
              <span className='text-[#c3a6ff]'>on autopilot.</span>
            </h1>
            <p className='mx-auto mt-6 max-w-[29rem] text-base leading-relaxed text-pretty text-slate-300 sm:text-lg lg:mx-0'>
              Dotabod runs Twitch predictions, answers chat commands and updates your MMR overlay
              while you play.
            </p>
            <div className='mt-8 flex flex-col items-center justify-center gap-3 min-[420px]:flex-row lg:justify-start'>
              <Link
                href='/dashboard'
                prefetch={false}
                className='inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#7841de]! px-5 font-semibold text-white! transition-colors hover:bg-[#6832c9]! min-[420px]:w-auto'
              >
                {session.status === 'authenticated' ? 'Go to dashboard' : 'Get started free'}
                <ArrowRight size={18} aria-hidden='true' />
              </Link>
              <Link
                href='/arteezy'
                className='inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-4 font-medium text-white! transition-colors hover:bg-white/10! min-[420px]:w-auto'
              >
                <Terminal size={18} aria-hidden='true' /> View commands
              </Link>
            </div>
          </div>
          <div className='relative mt-5 flex items-end px-0 pt-48 pb-10 sm:pt-56 lg:mt-0 lg:min-h-[34rem] lg:pb-12'>
            <Image
              src='/images/hero/anti-mage.webp'
              alt=''
              priority
              width={1200}
              height={690}
              unoptimized
              className='pointer-events-none absolute top-0 left-1/2 h-full w-auto max-w-none -translate-x-[59%] [mask-image:linear-gradient(transparent,black_18%,black_65%,transparent_95%),radial-gradient(ellipse_46%_69%_at_59%_38%,black_34%,transparent_86%)] [mask-composite:intersect]'
            />
            <ChatPreview />
          </div>
        </div>
        <div className='relative border-t border-white/10 py-7 sm:flex sm:items-center sm:gap-8'>
          <div className='flex shrink-0 items-center justify-between gap-2 sm:block'>
            <h2 className='text-base font-semibold text-white'>Live on Dotabod</h2>
            <Link
              href='/streamers'
              onClick={() => {
                track('homepage - browse all streamers')
              }}
              className='inline-flex items-center gap-1.5 text-sm text-purple-300! hover:underline'
            >
              All streamers <ArrowRight size={15} aria-hidden='true' />
            </Link>
          </div>
          <ul
            aria-label='Featured streamers'
            aria-busy={isLoading}
            className='mt-4 flex min-w-0 gap-5 overflow-x-auto py-1 sm:mt-0 sm:flex-1 sm:justify-between'
          >
            {isLoading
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
                      className='group flex w-16 flex-col items-center gap-2 text-xs text-gray-300! hover:text-white!'
                    >
                      <Image
                        src={image}
                        alt=''
                        width={44}
                        height={44}
                        unoptimized
                        onError={(event) => {
                          event.currentTarget.src = '/images/hero/default.png'
                        }}
                        className='size-11 rounded-full object-cover ring-2 ring-white/15 transition-colors group-hover:ring-purple-400'
                      />
                      <span className='max-w-full truncate'>{name}</span>
                    </Link>
                  </li>
                ))}
            {!isLoading && !streamers.length && (
              <li className='self-center text-sm text-gray-400'>
                Browse streamer profiles and their chat commands.
              </li>
            )}
            {showProfile && (
              <li className='self-center'>
                <Link
                  href={`/${user.name}`}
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
