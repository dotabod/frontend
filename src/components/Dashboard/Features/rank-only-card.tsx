import { Button, Form, Select, Spin } from 'antd'
import { clsx } from 'clsx'

import { Settings } from '@/lib/default-settings'
import { useUpdateSetting } from '@/lib/hooks/use-update-setting'
import { Card } from '@/ui/card'

import { ControlledTierSwitch } from './tier-switch'

// Rank mapping used to determine minimumRankTier from selected rank
const rankToTier = {
  Ancient: 60,
  Archon: 40,
  Crusader: 30,
  Divine: 70,
  Guardian: 20,
  Herald: 10,
  Immortal: 80,
  Legend: 50,
}

interface RankTierInfo {
  enabled: boolean
  minimumRank: keyof typeof rankToTier
  minimumRankTier: number
}

// Type for the form values which may be partial during submission
interface FormValues {
  minimumRank?: keyof typeof rankToTier
}

const ranks = Object.keys(rankToTier)

export const RankOnlyCard = () => {
  const {
    data: info,
    loading,
    updateSetting: updateInfo,
  } = useUpdateSetting<RankTierInfo>(Settings.rankOnly)

  const isEnabled = info.enabled
  const minimumRank = info.minimumRank || 'Herald'

  const handleFormSubmit = (values: FormValues) => {
    // Automatically determine the minimumRankTier based on the selected rank
    const rank = values.minimumRank ?? 'Herald'
    const minimumRankTier = rankToTier[rank] || rankToTier.Herald

    updateInfo({
      // Form is only enabled when rank only mode is enabled
      enabled: true,
      minimumRank: rank,
      minimumRankTier,
    })
  }

  return (
    <Card title='Rank-only chat' feature='rankOnly'>
      <div>Only viewers with a linked Dota 2 account at or above the selected rank can chat.</div>
      <div className='mt-5 flex items-center space-x-2'>
        <ControlledTierSwitch
          hideTierBadge
          settingKey={Settings.rankOnly}
          checked={isEnabled}
          onChange={(checked) => {
            const updatedInfo = {
              enabled: checked,
              minimumRank,
              minimumRankTier: info.minimumRankTier || rankToTier.Herald,
            }
            updateInfo(updatedInfo)
          }}
          label='Enable rank only mode'
        />
      </div>

      <div className={clsx(!isEnabled && 'opacity-40', 'mt-6')}>
        <Spin spinning={loading} tip='Loading'>
          <Form<FormValues>
            key={minimumRank}
            layout='vertical'
            initialValues={{
              minimumRank,
            }}
            name='rank-only-form'
            onFinish={handleFormSubmit}
          >
            <div className='flex flex-col md:flex-row md:gap-4'>
              <Form.Item colon={false} label='Minimum Rank' name='minimumRank'>
                <Select style={{ width: 150 }}>
                  {ranks.map((rank) => (
                    <Select.Option key={rank} value={rank}>
                      {rank}
                    </Select.Option>
                  ))}
                </Select>
              </Form.Item>
            </div>
            <Form.Item colon={false} shouldUpdate>
              {(form) => (
                <Button
                  type='primary'
                  htmlType='submit'
                  disabled={
                    !isEnabled ||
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
      </div>
    </Card>
  )
}
