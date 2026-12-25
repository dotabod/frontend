import { rename } from 'node:fs/promises'

import sharp from 'sharp'

// The overlay serves these WebP copies. The alpha channel stays lossless, so they cover exactly
// what the PNG covers. Smart subsampling keeps the small red and green map markers saturated.
const BLOCKER_WEBP_OPTIONS = { alphaQuality: 100, effort: 6, quality: 90, smartSubsample: true }

export const writeBlockerWebp = async (png) => {
  const output = png.replace(/\.png$/u, '.webp')
  const temporary = `${output}.${process.pid}.tmp.webp`
  await sharp(png).webp(BLOCKER_WEBP_OPTIONS).toFile(temporary)
  await rename(temporary, output)
  return output
}
