import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { render } from '@testing-library/react'
import * as flagpack from 'mantine-flagpack'
import { describe, expect, it } from 'vitest'

import { CountryFlag } from '../country-flag'

const publicDirectory = path.resolve(import.meta.dirname, '../../../../public')
const flagSource = (container: HTMLElement) =>
  /url\("?(?<source>[^")]+)/u.exec(container.querySelector('div')?.style.background ?? '')?.groups
    ?.source ?? ''
const packageCodes = Object.keys(flagpack).map((name) => name.replace(/Flag$/u, ''))

describe(CountryFlag, () => {
  it('shows every flag in the pack from its own file on the first render', () => {
    const sources = packageCodes.map((code) => {
      const { container } = render(<CountryFlag code={code} />)
      return flagSource(container)
    })

    expect(new Set(sources).size).toBe(packageCodes.length)
    for (const [index, source] of sources.entries()) {
      expect(source).toMatch(new RegExp(`^/flags/[0-9a-f]{12}/${packageCodes[index]}\\.svg$`, 'u'))
      expect(existsSync(path.join(publicDirectory, source))).toBeTruthy()
    }
  })

  it('accepts lower case codes and never uses an image that can show as broken', () => {
    const { container } = render(<CountryFlag code='se' />)
    expect(flagSource(container)).toMatch(/\/SE\.svg$/u)
    expect(container.querySelector('img')).toBeNull()
    expect(container.firstChild).toHaveStyle({
      height: '24px',
      marginBottom: '-1.5px',
      width: '30px',
    })
  })

  it.each(['', 'zz', 'usa', '../'])('shows the fallback for the unknown code "%s"', (code) => {
    const { container } = render(<CountryFlag code={code} fallback='-' />)
    expect(container.innerHTML).toBe('-')
    expect(render(<CountryFlag code={code} />).container.innerHTML).toBe('')
  })

  it('caches flags and hashed assets for good on the Worker', () => {
    const headers = readFileSync(path.join(publicDirectory, '_headers'), 'utf-8')
    for (const folder of ['_next/static', 'flags']) {
      expect(headers).toMatch(
        new RegExp(
          `^/${folder}/\\*\\r?\\n  Cache-Control: public, max-age=31536000, immutable`,
          'mu',
        ),
      )
    }
  })
})
