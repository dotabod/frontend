import { Plus } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import type { FC } from 'react'
import { Container } from 'src/components/container'

const faqs = [
  [
    {
      answer: (
        <div>
          Because we all have a little dota bod in us{' '}
          <Image
            className='inline align-bottom'
            src='/images/emotes/peepofat.gif'
            height={28}
            width={28}
            alt='peepofat'
            unoptimized
          />
          . But also because dotabot was taken.
        </div>
      ),
      question: 'Why the name Dotabod?',
    },
    {
      answer: `This feels like one-hundred percent a you problem. Dotabod is not responsible in any way for your marital grievances. But you could just tell her it's an investment in your streaming career.`,
      question:
        'How do I explain to my wife the money I withdraw from our joint bank account to use Dotabod?',
    },
    {
      answer:
        'Login with your Twitch account and you can begin using it right away. There will be a setup screen to guide you through the process.',
      question: 'How do I get started?',
    },
  ],
  [
    {
      answer:
        "People make their own choices. Some viewers won't like a minimap blocker. But your viewers will choose to like you more for it.",
      question: 'Will my viewers like this?',
    },
    {
      answer: 'Let’s just say it’s because stream snipers will never find us.',
      question: 'Why is Dotabod based?',
    },
    {
      answer:
        'You can use Dotabod even if you’re 9 years old. Or a dog. But there might be age limits to streaming on Twitch. So ask a parent first.',
      question: 'Is there any age limit to using Dotabod?',
    },
  ],
  [
    {
      answer:
        'We use the Dota 2 gamestate integration API, and give you a browser source overlay to use with OBS.',
      question: 'How does it work?',
    },
    {
      answer:
        'Not at all. In fact, Valve themselves sanction and allow this practice officially. Valve provides Gamestate Integration for Dota 2 so that any thirdparty apps, like Dotabod, can receive live data.',
      question: 'Isn’t this against TOS?',
    },
    {
      answer: 'Here’s the thing: yes.',
      question: 'Will this make me a better streamer?',
    },
  ],
]

export const Faqs: FC = () => (
  <section
    id='faqs'
    aria-labelledby='faqs-title'
    className='border-t border-white/10 py-14 [contain-intrinsic-block-size:auto_52rem] [content-visibility:auto] sm:py-20 lg:[contain-intrinsic-block-size:auto_38rem]'
  >
    <Container className='grid gap-8 lg:grid-cols-[2fr_3fr] lg:gap-16'>
      <div>
        <h2
          id='faqs-title'
          className='mb-0! text-3xl leading-tight font-semibold! tracking-[-0.04em] text-balance text-white sm:text-4xl'
        >
          Frequently asked questions
        </h2>
        <p className='mt-4! max-w-sm text-base leading-relaxed text-gray-300'>
          If you have anything else you want to ask,{' '}
          <Link
            href='/dashboard/help'
            prefetch={false}
            className='text-purple-300! hover:underline'
          >
            reach out to us through our help page
          </Link>
          .
        </p>
      </div>
      <div className='divide-y divide-white/10 border-y border-white/10'>
        {faqs.flat().map(({ question, answer }) => (
          <details key={question} className='group'>
            <summary className='flex! cursor-pointer list-none items-center justify-between gap-5 py-5 text-base font-medium text-gray-100 hover:text-purple-200 [&::-webkit-details-marker]:hidden'>
              {question}
              <Plus
                size={18}
                aria-hidden
                className='shrink-0 text-purple-300 group-open:rotate-45'
              />
            </summary>
            <div className='max-w-prose pe-6 pb-5 text-sm leading-relaxed text-gray-300 sm:text-base'>
              {answer}
            </div>
          </details>
        ))}
      </div>
    </Container>
  </section>
)
