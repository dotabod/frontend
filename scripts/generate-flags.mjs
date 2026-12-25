import { createHash } from 'node:crypto'
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import * as flags from 'mantine-flagpack'
import { renderToStaticMarkup } from 'react-dom/server'

// Write each flag to its own file, so a browser downloads only the flags it shows.
const files = Object.entries(flags).map(([name, Flag]) => {
  // Each flag is a Mantine box around one SVG element. Only the SVG is needed.
  const svg = renderToStaticMarkup(Flag({}).props.children)
  return {
    code: name.replace(/Flag$/u, ''),
    // A flag is 30 by 22.5 px. Browsers stretch an image to whole pixels, which blurs the
    // stripes, so each flag sits at the top of a 30 by 24 px canvas instead.
    // HTML knows the xlink prefix. A standalone SVG has to declare it.
    svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 32 25.6">${svg.replace('<svg ', '<svg preserveAspectRatio="xMidYMin" ')}</svg>`,
  }
})

// The folder name changes with the flags, so browsers can cache the files for good.
const version = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12)
const publicDirectory = new URL('../public/flags/', import.meta.url)
const directory = new URL(`${version}/`, publicDirectory)
await rm(publicDirectory, { force: true, recursive: true })
await mkdir(directory, { recursive: true })
await Promise.all([
  ...files.map(async ({ code, svg }) => {
    await writeFile(new URL(`${code}.svg`, directory), svg)
  }),
  copyFile(
    new URL('../LICENSE', import.meta.resolve('mantine-flagpack').replace(/esm\/[^/]+$/u, '')),
    new URL('LICENSE.txt', directory),
  ),
])

const generatedDirectory = new URL('../src/generated/', import.meta.url)
await mkdir(generatedDirectory, { recursive: true })
const manifest = { codes: files.map(({ code }) => code), path: `/flags/${version}` }
await writeFile(new URL('flags.json', generatedDirectory), `${JSON.stringify(manifest)}\n`)
console.log(`Wrote ${files.length} flags to ${fileURLToPath(directory)}`)
