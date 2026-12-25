import { fireEvent, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { renderDashboard } from '@/__tests__/components/Dashboard/render-dashboard'
import { Settings } from '@/lib/default-settings'

import { TierSlider } from '../tier-slider'

const Intensity = () => {
  const [value, setValue] = useState(0.5)
  return (
    <TierSlider
      settingKey={Settings['minimap-opacity']}
      label='Blocker intensity'
      min={0}
      max={1}
      step={0.05}
      value={value}
      onChange={setValue}
    />
  )
}

describe(TierSlider, () => {
  it('keeps the value on the page without opening a tooltip', () => {
    renderDashboard(<Intensity />, { status: 'ACTIVE' })
    const slider = screen.getByRole('slider')
    expect(screen.getByText('0.5')).toBeVisible()

    fireEvent.mouseEnter(slider)
    fireEvent.focus(slider)
    fireEvent.keyDown(slider, { key: 'ArrowRight', keyCode: 39 })

    expect(screen.getByText('0.55')).toBeVisible()
    expect(slider).toHaveAttribute('aria-valuenow', '0.55')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
