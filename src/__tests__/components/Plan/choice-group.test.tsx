import { act } from '@testing-library/react'
import { useState } from 'react'
import { hydrateRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { ChoiceGroup } from '@/components/Plan/choice-group'

type Period = 'monthly' | 'annual'

const options = [
  { label: 'Monthly', value: 'monthly' as const },
  { label: 'Annual', value: 'annual' as const },
]

const Periods = ({ onPick }: { onPick: (period: Period) => void }) => {
  const [period, setPeriod] = useState<Period>('monthly')
  return (
    <>
      <ChoiceGroup<Period>
        legend='Billing period'
        options={options}
        value={period}
        onChange={(next) => {
          onPick(next)
          setPeriod(next)
        }}
        disabled={false}
      />
      <output>{period}</output>
    </>
  )
}

const hydrate = async (beforeReact: (container: HTMLElement) => void) => {
  const onPick = vi.fn<(period: Period) => void>()
  const container = document.createElement('div')
  container.innerHTML = renderToString(<Periods onPick={onPick} />)
  document.body.append(container)
  beforeReact(container)
  let root: Root | undefined
  await act(async () => {
    root = hydrateRoot(container, <Periods onPick={onPick} />)
    await Promise.resolve()
  })
  const read = () => ({
    checked: container.querySelector<HTMLInputElement>('input:checked')?.value,
    shown: container.querySelector('output')?.textContent,
  })
  const state = read()
  act(() => {
    root?.unmount()
  })
  container.remove()
  return { ...state, onPick }
}

describe(ChoiceGroup, () => {
  it('keeps a choice made before React took over', async () => {
    const { checked, shown, onPick } = await hydrate((container) => {
      container.querySelector<HTMLInputElement>('input[value="annual"]')?.click()
    })

    expect(onPick).toHaveBeenCalledExactlyOnceWith('annual')
    expect({ checked, shown }).toStrictEqual({ checked: 'annual', shown: 'annual' })
  })

  it('reports nothing when the server choice was left alone', async () => {
    const { checked, shown, onPick } = await hydrate(() => {
      // Nobody touched the radios.
    })

    expect(onPick).not.toHaveBeenCalled()
    expect({ checked, shown }).toStrictEqual({ checked: 'monthly', shown: 'monthly' })
  })
})
