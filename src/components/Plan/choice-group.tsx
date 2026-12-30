import { clsx } from 'clsx'
import { useEffectEvent, useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface Choice<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  detail?: string
}

interface ChoiceGroupProps<T extends string> {
  legend: string
  hint?: string
  options: Choice<T>[]
  value: T
  onChange: (value: T) => void
  disabled: boolean
}

export const ChoiceGroup = <T extends string>({
  legend,
  hint,
  options,
  value,
  onChange,
  disabled,
}: ChoiceGroupProps<T>) => {
  const groupId = useId()
  const fieldset = useRef<HTMLFieldSetElement>(null)
  // The server's radios work before React does. Take over a choice made then, or the next render
  // undoes it.
  const keepEarlyChoice = useEffectEvent(() => {
    const checked = fieldset.current?.querySelector<HTMLInputElement>('input:checked')?.value
    const early = options.find((option) => option.value === checked)
    if (early !== undefined && early.value !== value) {
      onChange(early.value)
    }
  })
  // A layout effect runs before anything else can render and reset the radios.
  useLayoutEffect(() => {
    keepEarlyChoice()
  }, [])
  return (
    <fieldset ref={fieldset} disabled={disabled} className='relative mt-4! min-w-0'>
      <legend className='sr-only'>{legend}</legend>
      <div className='mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
        <span aria-hidden className='text-sm font-medium text-gray-200'>
          {legend}
        </span>
        {hint !== undefined && <span className='text-xs font-medium text-purple-300'>{hint}</span>}
      </div>
      <div
        className={clsx(
          'grid gap-1.5 sm:gap-2',
          options.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        {options.map((option) => (
          <label key={option.value} className='relative min-w-0'>
            <input
              type='radio'
              className='peer sr-only'
              name={groupId}
              value={option.value}
              checked={value === option.value}
              onChange={() => {
                onChange(option.value)
              }}
            />
            <span className='flex h-full min-h-11 cursor-pointer flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-lg border border-gray-600 bg-gray-950/50 px-1 py-2 text-sm text-gray-300 transition-colors peer-checked:border-purple-400 peer-checked:bg-purple-500/15 peer-checked:font-semibold peer-checked:text-purple-100 peer-checked:ring-1 peer-checked:ring-purple-400 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-purple-200 peer-disabled:cursor-wait hover:border-gray-400'>
              {option.icon}
              <span>{option.label}</span>
              {option.detail !== undefined && (
                <span className='w-full text-center text-xs font-normal tabular-nums'>
                  {option.detail}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
