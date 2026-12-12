import { describe, expect, it } from 'vitest'

import { matchesCommand } from '../matches-command'

const command = {
  alias: ['record'],
  cmd: '!wl',
  description: 'Your recent matches',
  title: 'Wins and losses',
}

describe(matchesCommand, () => {
  it.each([' !WL ', 'wl', 'record', '!RECORD', 'recent', 'losses', ' '])(
    'finds a command by %s',
    (term) => {
      expect(matchesCommand(command, term)).toBeTruthy()
    },
  )

  it('excludes a command with no matching alias', () => {
    expect(matchesCommand({ ...command, alias: [] }, '!record')).toBeFalsy()
  })
})
