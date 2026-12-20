import { clsx } from 'clsx'
import { m } from 'framer-motion'

import { Logomark } from '@/components/logo'
import { Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import type { WinChance } from '@/lib/hooks/use-socket'
import { useTransformRes } from '@/lib/hooks/use-transform-res'
import { motionProps } from '@/ui/utils'

import { AnimatedNumber } from './animated-number'

const SeparatorImg = ({
  pos,
  children,
  ...props
}: {
  pos: number
  children: React.ReactNode
} & React.ComponentProps<typeof Logomark>) => (
  <div
    className='relative bottom-[15px] transition-transform duration-300 ease-in-out'
    style={{
      transform: `translateX(calc(${Math.min(pos, 98)}% - 15px))`,
    }}
  >
    <Logomark
      {...props}
      className='rounded-full bg-black shadow-[0_0_10px_0_rgba(0,0,0,0.5)]'
      style={{
        height: '30px',
        width: '30px',
      }}
    />
    <div className='flex space-x-2'>{children}</div>
  </div>
)

const FillRadiant = ({ width }: { width: number }) => (
  <div
    className='absolute inset-0 origin-left rounded-l bg-linear-to-r from-green-500 to-lime-500 transition-transform duration-300 ease-in-out'
    style={{ transform: `scaleX(${width / 100})` }}
  />
)

const FillDire = ({ width }: { width: number }) => (
  <div
    className='absolute inset-0 origin-right rounded-r bg-linear-to-r from-red-600 to-red-500 transition-transform duration-300 ease-in-out'
    style={{ transform: `scaleX(${width / 100})` }}
  />
)

const Text = ({
  pos = null,
  className = '',
  children,
}: {
  pos?: number | null
  className?: string
  children: React.ReactNode
}) => (
  <div
    className={clsx(
      'text-shadow relative flex translate-x-[-50%] flex-col text-center text-sm text-white transition-transform duration-300 ease-in-out',
      className,
    )}
    style={{ transform: `translateX(${Math.min(pos ?? 0, 98)}%)` }}
  >
    {children}
  </div>
)

export const WinProbability = ({ radiantWinChance }: { radiantWinChance: WinChance }) => {
  const isEnabled = useSettingEnabled(Settings.winProbabilityOverlay)
  const res = useTransformRes()

  if (!isEnabled) {
    return null
  }

  // Make sure radiantWinChance.value is between 0 and 100
  const radiantWinChanceValue = Math.min(Math.max(radiantWinChance.value, 0), 100)

  return (
    <m.div id='win-probability' key='wp-overlay-inner' {...motionProps}>
      <div
        className={`relative rounded transition-opacity duration-200 ${
          radiantWinChance.visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <Text pos={radiantWinChanceValue}>
          <h1
            className='font-outline-2 text-center font-bold text-slate-50'
            style={{
              fontSize: res({ h: 20 }),
            }}
          >
            Win probability
          </h1>
        </Text>
        <div className='relative h-[5px] shadow-[0_0_10px_0_rgba(0,0,0,0.5)]'>
          <FillRadiant width={radiantWinChanceValue} />
          <FillDire width={100 - radiantWinChanceValue} />
        </div>
        <SeparatorImg pos={radiantWinChanceValue}>
          <Text className='font-outline-2 flex-row! text-center font-bold text-green-400!'>
            <AnimatedNumber from={100 - radiantWinChanceValue} to={radiantWinChanceValue} />
            <span>%</span>
          </Text>
          <Text className='font-outline-2 flex-row! text-center font-bold text-red-400!'>
            <AnimatedNumber from={radiantWinChanceValue} to={100 - radiantWinChanceValue} />
            <span>%</span>
          </Text>
        </SeparatorImg>

        <Text className='bottom-[20px]' pos={radiantWinChanceValue}>
          <span className='font-outline-2 text-slate-50'>(2m delay)</span>
        </Text>
      </div>
    </m.div>
  )
}
