import { Form, Input, InputNumber } from 'antd'

import { Settings } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { useDebouncedSetting } from './use-debounced-setting'

const StreamDelayCard = () => {
  const { data: delay, loading, updateSetting } = useUpdateSetting<number>(Settings.streamDelay)

  const [currentDelay, changeDelay] = useDebouncedSetting(delay, updateSetting)
  const totalSeconds = Math.abs(currentDelay) / 1000
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = Math.floor(totalSeconds % 60)

  const handleMinutesChange = (value: number | null) => {
    const nextMinutes = Math.max(0, Math.min(50, value ?? 0))
    changeDelay((nextMinutes * 60 + (nextMinutes === 50 ? 0 : seconds)) * 1000)
  }

  const handleSecondsChange = (value: number | null) => {
    const nextSeconds = minutes === 50 ? 0 : Math.max(0, Math.min(59, value ?? 0))
    changeDelay((minutes * 60 + nextSeconds) * 1000)
  }

  return (
    <Card className='relative' feature='streamDelay' title='Stream delay'>
      <div className='subtitle mb-2'>Delay Dotabod&apos;s responses to game events.</div>

      <Form layout='vertical'>
        <div className='flex items-end gap-4'>
          <Form.Item label='Minutes' colon={false} className='mb-0'>
            {!loading && (
              <InputNumber
                min={0}
                max={50}
                placeholder='0'
                className='w-[80px]!'
                value={minutes}
                onChange={handleMinutesChange}
              />
            )}
            {loading && <Input placeholder='Loading...' className='w-[80px]' disabled />}
          </Form.Item>

          <Form.Item label='Seconds' colon={false} className='mb-0'>
            {!loading && (
              <InputNumber
                min={0}
                max={minutes === 50 ? 0 : 59}
                placeholder='0'
                className='w-[80px]!'
                value={seconds}
                onChange={handleSecondsChange}
                disabled={minutes === 50}
              />
            )}
            {loading && <Input placeholder='Loading...' className='w-[80px]' disabled />}
          </Form.Item>
        </div>

        <div className='mt-2 text-xs text-gray-500'>Maximum: 50 minutes</div>
      </Form>
    </Card>
  )
}

export default StreamDelayCard
