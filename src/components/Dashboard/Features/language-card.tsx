import { Button, Progress, Select } from 'antd'
import { clsx } from 'clsx'

import NumberTicker from '@/components/magicui/number-ticker'
import useLanguageTranslations from '@/lib/hooks/use-language-translation'
import { useUpdateLocale } from '@/lib/hooks/use-update-setting'
import { languageOptions } from '@/lib/language-options'
import { Card } from '@/ui/card'

const SelectItem = ({ label, progress }: { label: string; progress?: number }) => (
  <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between sm:space-x-2'>
    <span>{label}</span>
    {progress !== undefined && Number.isFinite(progress) && (
      <div style={{ width: 170 }} className='min-w-fit'>
        <span
          className={clsx(
            'w-11',
            progress === 0 && 'text-gray-600',
            progress > 0 && progress < 80 && 'text-amber-600',
            progress > 80 && 'text-green-400',
          )}
        >
          <Progress size='small' percent={progress} />
        </span>
      </div>
    )}
  </div>
)

const indexProgress = (data: ReturnType<typeof useLanguageTranslations>['data']) => {
  const byId = new Map(
    data?.languageProgress?.map(({ data: progress }) => [
      progress.languageId,
      progress.translationProgress,
    ]),
  )
  const byLocale = new Map<string, number>()
  for (const { id, locale } of data?.project?.targetLanguages ?? []) {
    const progress = byId.get(id)
    if (progress !== undefined && !byLocale.has(locale)) {
      byLocale.set(locale, progress)
    }
  }
  return byLocale
}

const LanguageCard = () => {
  const { data: localeOption, loading: loadingLocale, update: updateLocale } = useUpdateLocale()

  const languageId = localeOption?.locale ?? 'en-US'
  const { isLoading, data } = useLanguageTranslations({
    languageId,
  })
  const progress = indexProgress(data)
  const languageProgress = progress.get(languageId)

  return (
    <Card>
      <div className='title'>
        <h3>Language</h3>
      </div>
      <div className='subtitle mb-2'>Choose the language Dotabod uses in Twitch chat.</div>
      {languageProgress !== undefined && (
        <div className='mt-4'>
          <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between'>
            <span>
              <NumberTicker value={languageProgress} />
              <span>% translated</span>
            </span>
          </div>
        </div>
      )}
      <div>
        <Select
          showSearch
          optionFilterProp='name'
          loading={loadingLocale || isLoading}
          placeholder='Language selector'
          className='w-full'
          options={languageOptions.map(({ label, value }) => ({
            label: <SelectItem label={label} progress={progress.get(value)} />,
            name: label,
            value,
          }))}
          value={localeOption?.locale}
          onChange={(value) => {
            updateLocale(value)
          }}
        />
      </div>

      <div className='mt-2'>
        <Button
          loading={isLoading}
          href='https://crowdin.com/project/dotabod'
          target='_blank'
          type='link'
        >
          {languageProgress !== undefined && languageProgress < 100
            ? 'Help complete on Crowdin'
            : 'Suggest a translation on Crowdin'}
        </Button>
      </div>
    </Card>
  )
}

export default LanguageCard
