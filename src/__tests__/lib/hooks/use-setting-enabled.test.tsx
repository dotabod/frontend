import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Settings } from '@/lib/default-settings'
import { SettingsListContext, useSettingEnabled } from '@/lib/hooks/use-setting-enabled'
import type { SettingsList } from '@/lib/hooks/use-setting-enabled'

const Readout = () => {
  const flags = useSettingEnabled(Settings.notablePlayersOverlayFlags)
  const right = useSettingEnabled(Settings.minimapRight)
  return (
    <output>
      {flags ? 'flags' : 'no flags'} / {right ? 'right' : 'left'}
    </output>
  )
}

const view = (settings?: SettingsList) => (
  <SettingsListContext.Provider value={settings}>
    <Readout />
  </SettingsListContext.Provider>
)

describe(useSettingEnabled, () => {
  it('applies explicit false and true on refresh, then restores defaults for removed keys', () => {
    const { rerender } = render(view())
    expect(screen.getByRole('status').textContent).toBe('flags / left')
    rerender(
      view([
        { key: Settings.notablePlayersOverlayFlags, value: false },
        { key: Settings.minimapRight, value: true },
      ]),
    )
    expect(screen.getByRole('status').textContent).toBe('no flags / right')
    rerender(view([]))
    expect(screen.getByRole('status').textContent).toBe('flags / left')
  })
})
