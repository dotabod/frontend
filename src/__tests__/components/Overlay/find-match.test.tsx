import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { FindMatch } from '@/components/Overlay/main/find-match'
import { Settings } from '@/lib/default-settings'
import { SettingsListContext } from '@/lib/hooks/use-setting-enabled'

describe(FindMatch, () => {
  it('renders the active queue label in the streamer locale over the blank asset', () => {
    render(
      <SettingsListContext value={[{ key: Settings.queueBlockerFindMatch, value: true }]}>
        <FindMatch locale='ru-RU' />
      </SettingsListContext>,
    )

    expect(screen.getByTestId('finding-match-label')).toHaveTextContent('Поиск игры')
    expect(screen.getByAltText('Finding Match')).toHaveAttribute(
      'src',
      '/images/overlay/finding-match.webp',
    )
  })
})
