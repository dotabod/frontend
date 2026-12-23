import { Button, Form, Input, Tag } from 'antd'
import { useEffect, useId, useReducer, useRef } from 'react'

import { useSaveOnExit } from '@/lib/hooks/use-save-on-exit'

import { initialEditor, predictionReducer, predictionStatus } from './prediction-editor'
import type { PredictionSettings } from './prediction-editor'

interface Props {
  settings: PredictionSettings
  disabled: boolean
  save: (value: PredictionSettings) => Promise<boolean>
}

const fields = [
  { key: 'title', label: 'Title', maxLength: 45 },
  { key: 'yes', label: 'Yes', maxLength: 25 },
  { key: 'no', label: 'No', maxLength: 25 },
  { key: 'duration', label: 'Duration' },
] as const

export const PredictionForm = ({ settings, disabled, save }: Props) => {
  const [state, dispatch] = useReducer(predictionReducer, settings, initialEditor)
  const { draft, pending, queued, conflict, failed } = state
  const started = useRef<typeof pending>(null)
  const id = useId()

  useEffect(() => {
    dispatch({ settings, type: 'refresh' })
  }, [settings])

  // oxlint-disable-next-line react-doctor/no-set-state-after-await-in-effect -- The reducer ignores a settled request that is no longer pending.
  useEffect(() => {
    if (!pending || started.current === pending) {
      return
    }
    started.current = pending
    const submit = async () => {
      const success = await save(pending).catch(() => false)
      dispatch({ request: pending, success, type: 'settled' })
    }
    void submit()
  }, [pending, save])

  useSaveOnExit(() => {
    if (queued) {
      void save(queued)
    }
  })

  const { canDiscard, canSave, dirty, errors, isDefault } = predictionStatus(state)
  const saveLabel = failed ? 'Retry save' : 'Save'
  const busy = Boolean(pending)

  return (
    <Form
      aria-label='Prediction settings'
      layout='vertical'
      noValidate
      onFinish={() => {
        if (!disabled) {
          dispatch({ type: 'save' })
        }
      }}
    >
      <div className='grid gap-x-4 sm:grid-cols-3'>
        {fields.map((field) => {
          const { key, label } = field
          const fieldId = `${id}-${key}`
          const error = errors[key]
          const duration = key === 'duration'
          const invalid = error !== undefined
          const help = error ?? (duration ? '30 to 1800 seconds' : null)
          return (
            <Form.Item
              key={key}
              className={key === 'title' ? 'sm:col-span-3' : undefined}
              label={label}
              htmlFor={fieldId}
              validateStatus={invalid ? 'error' : undefined}
              extra={
                key === 'title' && (
                  <span className='text-xs'>
                    <Tag>[heroname]</Tag>will be replaced with the hero name
                  </span>
                )
              }
            >
              <Input
                id={fieldId}
                aria-invalid={invalid}
                aria-describedby={help === null ? undefined : `${fieldId}-help`}
                disabled={disabled}
                placeholder={duration ? '240' : label}
                maxLength={duration ? undefined : field.maxLength}
                type={duration ? 'number' : 'text'}
                min={duration ? 30 : undefined}
                max={duration ? 1800 : undefined}
                value={draft[key]}
                onChange={(event) => {
                  dispatch({ field: key, type: 'edit', value: event.target.value })
                }}
              />
              {help !== null && (
                <div id={`${fieldId}-help`} className={invalid ? 'text-red-400' : 'text-gray-400'}>
                  {help}
                </div>
              )}
            </Form.Item>
          )
        })}
      </div>
      {conflict && (
        <div role='alert' className='mb-3 text-amber-300'>
          Prediction settings changed elsewhere. Discard to load them or keep your edits to
          overwrite them on save.
          <Button
            disabled={busy}
            onClick={() => {
              dispatch({ type: 'keep' })
            }}
          >
            Keep my edits
          </Button>
        </div>
      )}
      {failed && (
        <p role='alert' className='mb-3 text-red-400'>
          Couldn’t save the prediction. Your edits are still here.
        </p>
      )}
      <div className='mb-4 flex flex-wrap items-center gap-2'>
        <Button type='primary' htmlType='submit' disabled={disabled || !canSave}>
          {busy ? 'Queue save' : saveLabel}
        </Button>
        <Button
          disabled={!canDiscard || (busy && conflict)}
          onClick={() => {
            dispatch({ type: 'discard' })
          }}
        >
          Discard
        </Button>
        <Button
          disabled={disabled || isDefault}
          onClick={() => {
            dispatch({ type: 'defaults' })
          }}
        >
          Restore defaults
        </Button>
        <output className='text-xs text-gray-400'>
          {busy && 'Saving… '}
          {queued && 'Next save queued. '}
          {dirty && 'Unsaved changes'}
        </output>
      </div>
    </Form>
  )
}
