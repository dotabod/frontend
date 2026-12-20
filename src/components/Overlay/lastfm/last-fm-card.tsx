import { Typography } from 'antd'
import { clsx } from 'clsx'
import { AnimatePresence, m, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useTransformRes } from '@/lib/hooks/use-transform-res'

const { Text } = Typography

interface LastFmTrackType {
  artist: string
  title: string
  album?: string
  albumArt?: string | null
  url?: string
}

interface LastFmCardProps {
  mainScreen?: boolean
  track: LastFmTrackType | null
  className?: string
  transparent?: boolean
  compact?: boolean
}

// ResizeObserver supplies both dimensions after layout. Native transform
// keyframes handle the pauses and animation without timers or repeated reads.
const observeOverflow = (container: HTMLDivElement, label: HTMLDivElement) => {
  let containerWidth = 0
  let labelWidth = 0
  let animation: Animation | undefined
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === container) {
        containerWidth = entry.contentRect.width
      } else {
        labelWidth = entry.contentRect.width
      }
    }
    animation?.cancel()
    if (containerWidth <= 0 || labelWidth <= containerWidth) {
      return
    }
    const travel = labelWidth * 15
    const duration = 3500 + 2 * travel
    const start = 'translateX(0)'
    const end = `translateX(${containerWidth - labelWidth}px)`
    animation = label.animate(
      [
        { offset: 0, transform: start },
        { easing: 'ease-in-out', offset: 2000 / duration, transform: start },
        { offset: (2000 + travel) / duration, transform: end },
        { easing: 'ease-in-out', offset: (3500 + travel) / duration, transform: end },
        { offset: 1, transform: start },
      ],
      { duration, iterations: Number.POSITIVE_INFINITY },
    )
  })
  observer.observe(container)
  observer.observe(label)
  return () => {
    observer.disconnect()
    animation?.cancel()
  }
}

const ScrollingText = ({ text }: { text: string }) => {
  const reducedMotion = useReducedMotion()
  const containerRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const container = containerRef.current
    const label = textRef.current
    return reducedMotion !== true && container && label
      ? observeOverflow(container, label)
      : undefined
  }, [reducedMotion])

  return (
    <div ref={containerRef} className='overflow-hidden'>
      <div ref={textRef} className='inline-block whitespace-nowrap'>
        {text}
      </div>
    </div>
  )
}

const FALLBACK_IMAGE = 'https://cdn.7tv.app/emote/01FWR6BNTR0007SGPMW6AKG0Q9/4x.avif'

const isValidImageUrl = (url: string) => url.startsWith('https://') || url.startsWith('http://')

const AlbumArtImage = ({
  albumArt,
  album,
  imageSize,
}: {
  albumArt: string
  album?: string
  imageSize: number
}) => {
  const [imageLoaded, setImageLoaded] = useState(false)
  const [imageError, setImageError] = useState(false)
  const src = imageError || !isValidImageUrl(albumArt) ? FALLBACK_IMAGE : albumArt

  return (
    <m.img
      src={src}
      alt={`${album ?? 'Album'} cover`}
      width={imageSize}
      height={imageSize}
      initial={{ opacity: 0 }}
      animate={{ opacity: imageLoaded ? 1 : 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className='rounded rounded-sm object-cover'
      onError={() => {
        setImageError(true)
        setImageLoaded(true)
      }}
      onLoad={() => {
        setImageLoaded(true)
      }}
    />
  )
}

const LastFmCard = ({
  mainScreen = false,
  track,
  className = '',
  transparent = true,
}: LastFmCardProps) => {
  const isEnabled = useSettingEnabled(Settings.lastFmOverlay)
  const res = useTransformRes()
  const fontSize = res({ h: 14 })
  const imageSize = res({ h: 54 })
  const albumArt = track?.albumArt ?? ''

  if (!isEnabled || !track) {
    return null
  }

  return (
    <div
      className={clsx(
        'p-2',
        'rounded-lg text-sm shadow-lg transition-all duration-300',
        !transparent && 'bg-gray-900/80 backdrop-blur-md',
        !className && mainScreen && 'bg-transparent p-0 leading-none',
        transparent && 'bg-transparent',
        className,
        'max-w-[320px] shadow-lg shadow-gray-700/20',
      )}
    >
      <div className={clsx('flex items-center gap-2')}>
        <AnimatePresence mode='wait'>
          {albumArt.length > 0 && (
            <m.div
              key={albumArt}
              className='flex-shrink-0 overflow-hidden rounded-md shadow-md'
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
              style={{ width: imageSize }}
            >
              <AlbumArtImage albumArt={albumArt} album={track.album} imageSize={imageSize} />
            </m.div>
          )}
        </AnimatePresence>
        <div className='flex-1 overflow-hidden' style={{ fontSize }}>
          <AnimatePresence mode='wait'>
            <m.div
              key={`${track.title}-${track.artist}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.4 }}
              className='space-y-1'
            >
              <Text
                strong
                className={clsx(
                  'm-0 block p-0',
                  transparent ? 'text-white drop-shadow-sm' : 'text-gray-100',
                )}
              >
                <ScrollingText text={track.title} />
              </Text>
              <Text
                className={clsx(
                  'm-0 -mt-1 block p-0 text-xs',
                  transparent ? 'text-gray-200/90 drop-shadow-sm' : 'text-gray-300',
                )}
              >
                <ScrollingText text={track.artist} />
              </Text>
            </m.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

export default LastFmCard
