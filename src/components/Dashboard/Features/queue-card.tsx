import { Button, Form, Spin } from 'antd'
import { clsx } from 'clsx'
import Image from 'next/image'

import { defaultSettings, Settings } from '@/lib/default-settings'
import { useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { TierInput } from './tier-input'
import { TierSwitch } from './tier-switch'

const imageClass = 'mt-4 inline rounded-xl border-2 border-transparent'

const QueueCard = () => {
  const isEnabled = useSettingEnabled(Settings.queueBlocker)
  const isFindingMatchEnabled = useSettingEnabled(Settings.queueBlockerFindMatch)
  const {
    data: findMatchText,
    loading,
    updateSetting: updateFindMatchText,
  } = useUpdateSetting<string>(Settings.queueBlockerFindMatchText)

  return (
    <Card title='Queue blocker' feature='queueBlockerFindMatchText'>
      <div className='subtitle'>
        Hides the Play Dota and Finding Match indicators so viewers cannot infer your queue time.
      </div>
      <div className='mt-5 flex items-center space-x-2'>
        <TierSwitch
          hideTierBadge
          settingKey={Settings.queueBlocker}
          label='Enable queue blocker overlay'
        />
      </div>
      <div className='mt-5 mb-5 flex items-center space-x-2'>
        <TierSwitch
          hideTierBadge
          settingKey={Settings.queueBlockerFindMatch}
          label='Show finding match'
        />
      </div>
      <Spin spinning={loading} description='Loading'>
        <Form<{ text: string }>
          key={findMatchText}
          layout='vertical'
          initialValues={{ text: findMatchText }}
          name='bets-form'
          onFinish={({ text }) => {
            updateFindMatchText(text)
          }}
        >
          <Form.Item colon={false} label={<span>Custom find match text</span>} name='text'>
            <TierInput
              hideTierBadge
              settingKey={Settings.queueBlockerFindMatchText}
              placeholder={defaultSettings.queueBlockerFindMatchText}
              maxLength={45}
              helpText='Max 45 characters'
            />
          </Form.Item>
          <Form.Item colon={false} shouldUpdate>
            {(form) => (
              <Button
                type='primary'
                htmlType='submit'
                disabled={
                  !form.isFieldsTouched() ||
                  form.getFieldsError().some(({ errors }) => errors.length > 0)
                }
              >
                Save
              </Button>
            )}
          </Form.Item>
        </Form>
      </Spin>
      <div
        className={clsx(
          'mt-2 flex flex-col items-center space-y-12 transition-opacity',
          !isEnabled && 'opacity-40',
        )}
      >
        <div className='flex flex-wrap items-center justify-center space-x-4'>
          {isFindingMatchEnabled ? (
            <Image
              className={imageClass}
              alt='queue blocker'
              width={497}
              height={208}
              src='https://i.imgur.com/ZYHTWgq.png'
            />
          ) : (
            <Image
              className={imageClass}
              alt='queue blocker'
              width={497}
              height={208}
              src='https://i.imgur.com/PmMjd4V.png'
            />
          )}

          <Image
            className={imageClass}
            alt='queue blocker'
            width={204}
            height={247}
            src='https://i.imgur.com/ZHyrR1k.png'
          />
        </div>
      </div>
    </Card>
  )
}

export default QueueCard
