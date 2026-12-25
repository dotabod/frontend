#!/usr/bin/env node
// Writes the WebP copies the website serves. Production does not resize images, so each copy is
// already the size its page needs. The PNGs stay: the overlay and outside links use them.
//
//   node scripts/encode-page-images.mjs

import { mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

const images = path.join(import.meta.dirname, '../public/images')
const encode = async (input, output, { quality, width }) => {
  await sharp(path.join(images, input))
    .resize({ width })
    .webp({ alphaQuality: 100, effort: 6, quality, smartSubsample: true })
    .toFile(path.join(images, output))
}

await mkdir(path.join(images, 'ranks/small'), { recursive: true })
const rankFiles = await readdir(path.join(images, 'ranks'))
const medals = rankFiles.filter((file) => file.endsWith('.png'))

await Promise.all([
  // /streamers draws medals at up to 36 CSS pixels, so 108 covers a 3x screen.
  ...medals.map(async (file) => {
    await encode(`ranks/${file}`, `ranks/small/${file.replace('.png', '.webp')}`, {
      quality: 80,
      width: 108,
    })
  }),
  ...[
    ['dashboard/just-aegis-timer.png', 'dashboard/just-aegis-timer.webp'],
    ['dashboard/mmr-tracker.png', 'dashboard/mmr-tracker.webp'],
    ['dashboard/rosh-timer.png', 'dashboard/rosh-timer.webp'],
    ['dashboard/wl-overlay.png', 'dashboard/wl-overlay.webp'],
    ['ranks/61.png', 'ranks/61.webp'],
    ['ranks/92.png', 'ranks/92.webp'],
  ].map(async ([input, output]) => {
    await encode(input, output, { quality: 90 })
  }),
])
