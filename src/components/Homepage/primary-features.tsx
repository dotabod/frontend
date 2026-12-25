import Image from 'next/image'

import { Container } from '@/components/container'

export const PrimaryFeatures = () => (
  <section
    id='features'
    aria-labelledby='features-title'
    className='bg-gray-950 pb-14 text-white sm:pb-20'
  >
    <Container>
      <div className='pt-12 sm:pt-16'>
        <h2
          id='features-title'
          className='mb-0! text-3xl leading-tight font-semibold! tracking-[-0.04em] text-balance text-white sm:text-4xl'
        >
          What happens when you queue up?
        </h2>
        <div className='mt-8 grid gap-8 md:grid-cols-3 md:gap-5'>
          <article>
            <div className='flex h-48 items-center justify-center rounded-2xl border border-white/10 bg-linear-to-br from-[#292145] to-gray-900 px-4'>
              <div className='w-full max-w-72 text-sm'>
                <p className='mb-4 font-semibold'>Will we win this match?</p>
                <div className='flex justify-between font-bold'>
                  <span className='text-[#79bdff]'>Yes · 62%</span>
                  <span className='text-[#ff8cc7]'>No · 38%</span>
                </div>
                <div
                  className='mt-2 flex h-3 gap-1 overflow-hidden rounded-full'
                  aria-hidden='true'
                >
                  <div className='w-[62%] bg-[#52a4ff]' />
                  <div className='flex-1 bg-[#ff64b1]' />
                </div>
              </div>
            </div>
            <h3 className='mb-0! pt-5 text-xl font-semibold! tracking-tight text-white'>
              Twitch predictions
            </h3>
            <p className='mt-2! mb-0! leading-relaxed text-pretty text-gray-300 sm:text-base'>
              Viewers put channel points on the outcome. Dotabod opens and settles each prediction
              automatically.
            </p>
          </article>
          <article>
            <div className='flex h-48 items-center justify-center rounded-2xl border border-white/10 bg-linear-to-br from-[#162b36] to-gray-900 px-4'>
              <div className='flex max-w-72 flex-col gap-3 text-sm leading-5 [&_p]:m-0!'>
                <p>
                  <strong className='text-purple-300'>Dotabod</strong> Roshan has been slain!
                </p>
                <p>
                  <strong className='text-purple-300'>Dotabod</strong> Anti-Mage picked up the Aegis
                  of the Immortal.
                </p>
                <p>
                  <strong className='text-teal-300'>mid_or_feed</strong>{' '}
                  <Image
                    className='inline'
                    src='/images/emotes/peepoclap.webp'
                    alt='Clapping'
                    width={26}
                    height={22}
                    unoptimized
                  />
                </p>
              </div>
            </div>
            <h3 className='mb-0! pt-5 text-xl font-semibold! tracking-tight text-white'>
              Automatic chat updates
            </h3>
            <p className='mt-2! mb-0! leading-relaxed text-pretty text-gray-300 sm:text-base'>
              Keep chat up to speed on Roshan kills, Aegis pickups and pauses. You choose which
              events to announce.
            </p>
          </article>
          <article>
            <div className='flex h-48 items-start justify-center overflow-hidden rounded-2xl border border-white/10 bg-linear-to-br from-[#173137] to-gray-900 pt-5'>
              <Image
                className='-rotate-6 rounded-lg'
                src='/images/overlay/minimap/741-Complex-Large-AntiStreamSnipeMap.webp'
                width={215}
                height={215}
                alt='Minimap cover showing terrain and camps'
              />
            </div>
            <h3 className='mb-0! pt-5 text-xl font-semibold! tracking-tight text-white'>
              Stream snipe protection
            </h3>
            <p className='mt-2! mb-0! leading-relaxed text-pretty text-gray-300 sm:text-base'>
              Hide your picks during the draft and cover the minimap on stream without changing your
              own view.
            </p>
          </article>
        </div>
      </div>
    </Container>
  </section>
)
