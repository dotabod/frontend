import Image from 'next/image'
import useSWR from 'swr'
import { z } from 'zod'

import { useTransformRes } from '@/lib/hooks/use-transform-res'

const bttvEmotes = z.array(z.object({ code: z.string(), id: z.string() }))
const bttvResponse = z.object({ channelEmotes: bttvEmotes, sharedEmotes: bttvEmotes })
const sevenTvResponse = z.object({
  emote_set: z.object({ emotes: z.array(z.object({ id: z.string(), name: z.string() })) }),
})

const emoteOptions = {
  dedupingInterval: 60_000,
  revalidateOnFocus: false,
  shouldRetryOnError: false,
}

const fetchBttv = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) {
    return null
  }
  const { channelEmotes, sharedEmotes } = bttvResponse.parse(await response.json())
  return new Map([...sharedEmotes, ...channelEmotes].map(({ code, id }) => [code, id]))
}

const fetchSevenTv = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) {
    return null
  }
  const { emote_set: set } = sevenTvResponse.parse(await response.json())
  return new Map(set.emotes.map(({ id, name }) => [name, id]))
}

export const TextWithEmotes = ({
  providerAccountId,
  text,
}: {
  providerAccountId?: string
  text: string
}) => {
  const res = useTransformRes()
  const id = encodeURIComponent(providerAccountId ?? '')

  // Both providers can be absent or slow. Resolve each independently so one
  // missing account never prevents the other channel's emotes from appearing.
  const { data: bttv } = useSWR(
    id === '' ? null : `https://api.betterttv.net/3/cached/users/twitch/${id}`,
    fetchBttv,
    emoteOptions,
  )
  const { data: sevenTv } = useSWR(
    id === '' ? null : `https://7tv.io/v3/users/twitch/${id}`,
    fetchSevenTv,
    emoteOptions,
  )

  return (
    <div className='space-x-1 text-slate-50'>
      {Array.from(text.matchAll(/\S+/gu), ({ 0: word, index }) => {
        const bttvId = bttv?.get(word)
        const emoteId = bttvId ?? sevenTv?.get(word)
        const key = `${word}-${index}`
        if (emoteId === undefined) {
          return <span key={key}>{word}</span>
        }
        const cdn = bttvId === undefined ? 'cdn.7tv.app' : 'cdn.betterttv.net'
        return (
          <Image
            key={key}
            unoptimized
            src={`https://${cdn}/emote/${emoteId}/2x.webp`}
            alt={word}
            width={res({ w: 25 })}
            height={res({ h: 25 })}
            className='mx-1 inline'
          />
        )
      })}
    </div>
  )
}
