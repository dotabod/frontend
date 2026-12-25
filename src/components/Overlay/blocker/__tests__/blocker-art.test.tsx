import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { describe, expect, it } from 'vitest'

import { Settings } from '@/lib/default-settings'
import { SettingsListContext } from '@/lib/hooks/use-setting-enabled'
import store from '@/lib/redux/store'

import { HeroBlocker } from '../hero-blocker'
import { MinimapBlocker } from '../minimap-blocker'

describe('blocker art', () => {
  it.each(['picks', 'strategy', 'strategy-2'] as const)('serves the %s art as WebP', (type) => {
    render(<HeroBlocker teamName='dire' type={type} />)

    expect(screen.getByAltText(`${type} blocker`)).toHaveAttribute(
      'src',
      `/images/overlay/${type}/block-dire-${type}.webp`,
    )
  })

  it.each([
    { file: '741-Complex-Large', simple: false, xl: false },
    { file: '741-Simple-XLarge', simple: true, xl: true },
  ])('serves $file as WebP', ({ file, simple, xl }) => {
    render(
      <Provider store={store}>
        <SettingsListContext
          value={[
            { key: Settings['minimap-simple'], value: simple },
            { key: Settings['minimap-xl'], value: xl },
          ]}
        >
          <MinimapBlocker block={{ matchId: 1, team: 'dire', type: 'playing' }} />
        </SettingsListContext>
      </Provider>,
    )

    expect(screen.getByAltText('minimap blocker')).toHaveAttribute(
      'src',
      `/images/overlay/minimap/${file}-AntiStreamSnipeMap.webp`,
    )
  })
})
