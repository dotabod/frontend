// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { brotliDecompressSync } from 'node:zlib'

import { describe, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '../../..')
const readText = (file: string) => readFileSync(path.join(root, file), 'utf-8')

// Positions in the WOFF2 list of known table names. See https://www.w3.org/TR/WOFF2/#table_dir_format
const knownTables = new Map([
  [0, 'cmap'],
  [10, 'glyf'],
  [11, 'loca'],
  [27, 'GPOS'],
  [28, 'GSUB'],
  [47, 'fvar'],
])

const readTables = (file: string) => {
  const font = readFileSync(path.join(root, 'public', file))
  let position = 48
  const readLength = () => {
    let value = 0
    let byte = 0
    do {
      byte = font.readUInt8(position)
      position += 1
      value = value * 128 + (byte % 128)
    } while (byte >= 128)
    return value
  }

  const entries: { length: number; name: string }[] = []
  for (let index = 0; index < font.readUInt16BE(12); index += 1) {
    const flags = font.readUInt8(position)
    position += 1
    const known = flags % 64
    if (known === 63) {
      position += 4
    }
    const name = knownTables.get(known) ?? ''
    const version = Math.floor(flags / 64)
    const originalLength = readLength()
    const transformed = name === 'glyf' || name === 'loca' ? version !== 3 : version !== 0
    entries.push({ length: transformed ? readLength() : originalLength, name })
  }

  const data = brotliDecompressSync(font.subarray(position, position + font.readUInt32BE(20)))
  const tables = new Map<string, Buffer>()
  let offset = 0
  for (const { length, name } of entries) {
    tables.set(name, data.subarray(offset, offset + length))
    offset += length
  }
  return (name: string) => {
    const table = tables.get(name)
    if (table === undefined) {
      throw new Error(`${file} has no ${name} table`)
    }
    return table
  }
}

const readSegments = (table: Buffer) => {
  const found: number[] = []
  const segments = table.readUInt16BE(6) / 2
  for (let index = 0; index < segments; index += 1) {
    const end = table.readUInt16BE(14 + index * 2)
    const start = table.readUInt16BE(16 + (segments + index) * 2)
    const delta = table.readUInt16BE(16 + (segments * 2 + index) * 2)
    const rangePosition = 16 + (segments * 3 + index) * 2
    const range = table.readUInt16BE(rangePosition)
    for (let code = start; code <= end && code < 0xff_ff; code += 1) {
      const glyph =
        range === 0
          ? (code + delta) % 0x1_00_00
          : table.readUInt16BE(rangePosition + range + (code - start) * 2)
      if (glyph !== 0) {
        found.push(code)
      }
    }
  }
  return found
}

const expand = (start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, index) => start + index)

const readCharacters = (cmap: Buffer) => {
  const found = new Set<number>()
  for (let index = 0; index < cmap.readUInt16BE(2); index += 1) {
    const table = cmap.subarray(cmap.readUInt32BE(8 + index * 8))
    const format = table.readUInt16BE(0)
    if (format === 4) {
      for (const code of readSegments(table)) {
        found.add(code)
      }
    } else if (format === 12) {
      for (let group = 0; group < table.readUInt32BE(12); group += 1) {
        const position = 16 + group * 12
        for (const code of expand(table.readUInt32BE(position), table.readUInt32BE(position + 4))) {
          found.add(code)
        }
      }
    }
  }
  return [...found].toSorted((a, b) => a - b)
}

const readFeatures = (table: Buffer) => {
  const list = table.subarray(table.readUInt16BE(6))
  return Array.from({ length: list.readUInt16BE(0) }, (_, index) =>
    list.toString('latin1', 2 + index * 6, 6 + index * 6),
  )
}

const readFont = (file: string) => {
  const table = readTables(file)
  const fvar = table('fvar')
  const axis = fvar.subarray(fvar.readUInt16BE(4))
  return {
    characters: readCharacters(table('cmap')),
    features: [...readFeatures(table('GSUB')), ...readFeatures(table('GPOS'))],
    weights: [axis.toString('latin1', 0, 4), axis.readInt32BE(4), axis.readInt32BE(12)],
  }
}

const faces = [
  ...readText('src/styles/tailwind.css').matchAll(/@font-face \{(?<body>[^}]+)\}/gu),
].flatMap((match) => {
  const body = match.groups?.body ?? ''
  if (!body.includes("'Inter'") || !body.includes('font-style: normal')) {
    return []
  }
  const range = [...body.matchAll(/U\+(?<start>[0-9A-F]+)(?:-(?<end>[0-9A-F]+))?/gu)].flatMap(
    ({ groups }) => {
      const start = Number.parseInt(groups?.start ?? '', 16)
      return expand(start, groups?.end === undefined ? start : Number.parseInt(groups.end, 16))
    },
  )
  return [{ body, range, url: /url\('(?<url>[^']+)'\)/u.exec(body)?.groups?.url ?? '' }]
})
const original = readFont('/fonts/Inter-roman.var.woff2')

describe('the split Inter font', () => {
  it('covers every original character once', () => {
    expect(faces).toHaveLength(2)
    expect(original.characters).toHaveLength(2505)
    expect(faces.flatMap(({ range }) => range).toSorted((a, b) => a - b)).toStrictEqual(
      original.characters,
    )
  })

  it.each(faces)('$url holds what its CSS promises', ({ body, range, url }) => {
    const font = readFont(url)
    expect(font.characters).toStrictEqual(range)
    expect(font.weights).toStrictEqual(original.weights)
    expect(font.features).toStrictEqual(expect.arrayContaining(['tnum', 'calt', 'kern']))
    expect(body).toContain('font-display: block')
  })

  it('preloads only the Latin file, at the address the CSS uses', () => {
    const preloads = readText('src/components/Homepage/homepage-shell.tsx').match(
      /\/fonts\/[^'"]+/gu,
    )
    expect(preloads).toStrictEqual([faces.find(({ range }) => range.includes(65))?.url])
  })

  it('caches both files and hashed assets for good', () => {
    const headers = readText('public/_headers')
    for (const rule of ['/_next/static/*', '/fonts/Inter-roman-*']) {
      expect(headers.replaceAll('\r', '')).toContain(
        `${rule}\n  Cache-Control: public, max-age=31536000, immutable`,
      )
    }
    for (const { url } of faces) {
      expect(url).toMatch(/^\/fonts\/Inter-roman-[a-z]+\.[0-9a-f]{8}\.woff2$/u)
    }
  })
})
