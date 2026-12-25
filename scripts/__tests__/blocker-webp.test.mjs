import { stat } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

const names = [
  ...['picks', 'strategy', 'strategy-2'].flatMap((type) =>
    ['radiant', 'dire'].map((team) => `${type}/block-${team}-${type}`),
  ),
  ...['Complex', 'Simple'].flatMap((style) =>
    ['Large', 'XLarge'].map((size) => `minimap/741-${style}-${size}-AntiStreamSnipeMap`),
  ),
  'finding-match',
  'finding-match-old',
]

const readPixels = async (file) =>
  await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

const compare = (png, webp) => {
  let changedAlpha = 0
  let squaredError = 0
  let visible = 0
  for (let offset = 0; offset < png.length; offset += 4) {
    const alpha = png[offset + 3]
    if (alpha !== webp[offset + 3]) {
      changedAlpha += 1
    }
    if (alpha > 0) {
      visible += 3
      for (let channel = offset; channel < offset + 3; channel += 1) {
        squaredError += (png[channel] - webp[channel]) ** 2
      }
    }
  }
  return { changedAlpha, rootMeanSquare: Math.sqrt(squaredError / visible) }
}

describe('blocker WebP art', () => {
  it.each(names)('%s covers and looks like its PNG', async (name) => {
    const file = path.resolve('public/images/overlay', name)
    const [png, webp, pngFile, webpFile] = await Promise.all([
      readPixels(`${file}.png`),
      readPixels(`${file}.webp`),
      stat(`${file}.png`),
      stat(`${file}.webp`),
    ])
    const { changedAlpha, rootMeanSquare } = compare(png.data, webp.data)

    expect(webp.info).toMatchObject({ height: png.info.height, width: png.info.width })
    // A more transparent pixel would show viewers what the blocker hides.
    expect(changedAlpha).toBe(0)
    // Fails when a PNG is replaced without encoding its WebP again.
    expect(rootMeanSquare).toBeLessThan(8)
    expect(webpFile.size * 4).toBeLessThan(pngFile.size)
  })
})
