#!/usr/bin/env node
// Writes the WebP copy the overlay serves next to each blocker PNG given.
//
//   node scripts/encode-blocker-art.mjs public/images/overlay/picks/*.png

import { writeBlockerWebp } from './lib/blocker-webp.mjs'

const inputs = process.argv.slice(2)
if (inputs.length === 0 || inputs.some((input) => !input.endsWith('.png'))) {
  console.error('Usage: node scripts/encode-blocker-art.mjs <blocker.png> [...]')
  process.exit(1)
}

const outputs = await Promise.all(inputs.map(writeBlockerWebp))
console.log(outputs.join('\n'))
