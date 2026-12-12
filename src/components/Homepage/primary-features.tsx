import Image from 'next/image'

import { Container } from '@/components/container'

export const PrimaryFeatures = () => (
  <section id='features' aria-labelledby='features-title' className='bg-[#0d101a] pb-16 text-white'>
    <Container>
      <div className='border-t border-white/10 pt-12'>
        <h2
          id='features-title'
          className='text-3xl leading-tight font-semibold! tracking-tight text-balance text-white sm:text-4xl'
        >
          What happens when you queue up?
        </h2>
        <div className='mt-9 grid gap-10 md:grid-cols-3 md:gap-6'>
          <article>
            <div className='flex h-48 items-center justify-center rounded-2xl bg-[#211b33] px-4'>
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
            <h3 className='pt-5 text-xl font-semibold! text-white'>Twitch predictions</h3>
            <p className='mt-2 leading-relaxed text-slate-300'>
              Viewers put channel points on the outcome. Dotabod opens and settles each prediction
              automatically.
            </p>
          </article>
          <article>
            <div className='flex h-48 items-center justify-center rounded-2xl bg-[#18242c] px-4'>
              <div className='max-w-72 space-y-3 text-sm'>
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
                    height={26}
                    unoptimized
                  />
                </p>
              </div>
            </div>
            <h3 className='pt-5 text-xl font-semibold! text-white'>Automatic chat updates</h3>
            <p className='mt-2 leading-relaxed text-slate-300'>
              Keep chat up to speed on Roshan kills, Aegis pickups and pauses. You choose which
              events to announce.
            </p>
          </article>
          <article>
            <div className='flex h-48 items-start justify-center overflow-hidden rounded-2xl bg-[#172628] pt-5'>
              <Image
                className='-rotate-6 rounded-lg'
                src='/images/overlay/minimap/741-Complex-Large-AntiStreamSnipeMap.png'
                width={215}
                height={215}
                alt='Minimap cover showing terrain and camps'
              />
            </div>
            <h3 className='pt-5 text-xl font-semibold! text-white'>Stream snipe protection</h3>
            <p className='mt-2 leading-relaxed text-slate-300'>
              Hide your picks during the draft and cover the minimap on stream without changing your
              own view.
            </p>
          </article>
        </div>
      </div>
    </Container>
  </section>
)
