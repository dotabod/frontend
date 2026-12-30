import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PrimaryFeatures } from '@/components/Homepage/primary-features'
import { SecondaryFeatures } from '@/components/Homepage/secondary-features'
import { StreamersDirectory } from '@/components/Streamers/streamers-directory'
import { smallMedal } from '@/lib/ranks'

const publicFolder = path.join(process.cwd(), 'public')
const size = (url: string) => statSync(path.join(publicFolder, url)).size

const localImages = (container: HTMLElement) => {
  const urls = [...container.querySelectorAll('img')].map((image) => {
    const url = new URL(image.src)
    return url.searchParams.get('url') ?? url.pathname
  })
  return [...new Set(urls)].filter((url) => url.startsWith('/images/'))
}

// Production sends the file as it is, whatever width next/image asks for.
describe('images on public pages', () => {
  it('keeps every homepage feature image under 50 KB', () => {
    const { container } = render(
      <>
        <PrimaryFeatures />
        <SecondaryFeatures />
      </>,
    )
    const images = localImages(container)

    expect(images).toContain('/images/dashboard/wl-overlay.webp')
    expect(images.filter((url) => size(url) > 50_000)).toStrictEqual([])
  })

  it('shows small medals on the streamer list', () => {
    const { container } = render(
      <StreamersDirectory
        live={[]}
        roster={[
          {
            displayName: null,
            followers: null,
            image: null,
            isLive: false,
            lastMatchLabel: null,
            mmr: 1200,
            name: 'guardian',
            standing: null,
            tier: 'guardian',
          },
        ]}
      />,
    )
    const medals = localImages(container).filter((url) => url.includes('/ranks/'))

    expect(medals.length).toBeGreaterThan(0)
    expect(medals.filter((url) => size(url) > 9000)).toStrictEqual([])
  })

  it('has a small copy of every medal', () => {
    const files = readdirSync(path.join(publicFolder, 'images/ranks'))
    const medals = files.filter((file) => file.endsWith('.png'))

    expect(medals).toHaveLength(39)
    expect(medals.filter((file) => size(`/images/ranks/${smallMedal(file)}`) > 9000)).toStrictEqual(
      [],
    )
  })
})

describe('browser caching of the files images load from', () => {
  const headers = readFileSync(path.join(publicFolder, '_headers'), 'utf-8').replaceAll('\r', '')
  const cached = [
    ...headers.matchAll(/^(?<rule>\/\S+)\n {2}Cache-Control: public, max-age=/gmu),
  ].map((match) => String(match.groups?.rule))
  const folders = readdirSync(path.join(publicFolder, 'images'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)

  it('keeps every image folder except the overlay art and dev screenshots', () => {
    // The flags folder under public/ is a different one, with hashed names.
    const expected = folders.filter((folder) => folder !== 'overlay' && folder !== 'dev')

    expect(cached).toStrictEqual(
      expect.arrayContaining(expected.map((folder) => `/images/${folder}/*`)),
    )
    expect(cached.filter((rule) => rule.startsWith('/images/overlay'))).toStrictEqual([])
  })

  it('gives every font a single cache rule', () => {
    const fontRules = cached.filter((rule) => rule.startsWith('/fonts/'))
    const matching = readdirSync(path.join(publicFolder, 'fonts'))
      // Nothing loads the unsplit Inter file any more.
      .filter((file) => file !== 'Inter-roman.var.woff2')
      .map((file) => fontRules.filter((rule) => `/fonts/${file}`.startsWith(rule.replace('*', ''))))

    expect(matching.map((rules) => rules.length)).toStrictEqual(matching.map(() => 1))
  })
})
