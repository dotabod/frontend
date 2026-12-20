import { Center, Progress } from '@mantine/core'
import { m } from 'framer-motion'
import Countdown, { zeroPad } from 'react-countdown'
import type { CountdownRenderProps } from 'react-countdown'

import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { motionProps } from '@/ui/utils'

import { TextWithEmotes } from './text-with-emotes'

export interface PollData {
  title: string
  endDate: number | string | Date
  choices: { title: string; totalVotes?: number }[]
}

const PollColors = [
  '#3159ff',
  '#ee27a6',
  '#8d8d00',
  '#00b700',
  '#bf0000',
  '#4B0082',
  '#9400D3',
  '#00bb68',
  '#c46300',
  '#c60000',
]
const renderTimer = ({ minutes, seconds, completed }: CountdownRenderProps) =>
  completed ? null : (
    <span className='font-outline-2 text-slate-50'>
      {zeroPad(minutes)}:{zeroPad(seconds)}
    </span>
  )

export const PollOverlay = ({
  providerAccountId,
  title,
  choices,
  endDate,
  onComplete,
}: PollData & { onComplete: () => void; providerAccountId?: string }) => {
  const res = useTransformRes()
  const totalVotes = choices.reduce((acc, choice) => acc + (choice.totalVotes ?? 0), 0)
  const choicesWithPercent = choices.map((choice) => {
    const percent =
      totalVotes > 0
        ? Math.round(((choice.totalVotes ?? 0) / totalVotes) * 100)
        : Math.round(100 / choices.length)
    return { ...choice, percent }
  })

  return (
    <m.div key='poll-overlay-inner' {...motionProps}>
      <h1
        className='font-outline-2 text-center font-bold text-slate-50'
        style={{
          fontSize: res({ h: 20 }),
        }}
      >
        <TextWithEmotes providerAccountId={providerAccountId} text={title} />
      </h1>
      <Progress.Root
        size={res({ w: 24 })}
        className='border border-slate-600 shadow-lg'
        radius='lg'
      >
        {choicesWithPercent.map((choice, i) => (
          <Progress.Section
            key={choice.title}
            value={choice.percent}
            color={PollColors[i] || PollColors[0]}
          >
            <Progress.Label>{`${choice.title}${
              choice.totalVotes !== undefined && choice.totalVotes > 0
                ? ` ${choice.percent}% (${choice.totalVotes.toLocaleString()})`
                : ''
            }`}</Progress.Label>
          </Progress.Section>
        ))}
      </Progress.Root>
      <Center>
        {endDate !== '' && endDate !== 0 && (
          <Countdown onComplete={onComplete} renderer={renderTimer} date={endDate} />
        )}
      </Center>
    </m.div>
  )
}
