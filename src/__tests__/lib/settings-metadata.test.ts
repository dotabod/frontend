import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import CommandDetail from '@/components/Dashboard/command-detail'
import { chatterInfo } from '@/components/Dashboard/Features/chatter-info'
import { settingsMetadata } from '@/lib/settings-metadata'

const anchors = (page: string, files: string[], dynamicIds: string[] = []) => {
  const ids = files.flatMap((file) =>
    [
      ...readFileSync(path.resolve(process.cwd(), 'src', file), 'utf-8').matchAll(
        /\bid='(?<id>[^']+)'/gu,
      ),
    ].map((match) => match.groups?.id),
  )
  return [...ids, ...dynamicIds].map((id) => `${page}#${id}`)
}

const existingAnchors = new Set([
  ...anchors('/dashboard/commands', [], Object.keys(CommandDetail)),
  ...anchors('/dashboard/features', ['pages/dashboard/features/index.tsx']),
  ...anchors('/dashboard/features/advanced', ['pages/dashboard/features/advanced.tsx']),
  ...anchors(
    '/dashboard/features/chat',
    [
      'pages/dashboard/features/chat.tsx',
      'components/Dashboard/Features/chatter-card.tsx',
      'components/Dashboard/Features/dotabod-chatter.tsx',
    ],
    Object.keys(chatterInfo).map((key) => `chatters.${key}`),
  ),
  ...anchors('/dashboard/features/overlay', ['pages/dashboard/features/overlay.tsx']),
])

describe('settings search index', () => {
  it('has unique keys', () => {
    const keys = settingsMetadata.map((item) => item.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('only links to sections that exist', () => {
    const broken = settingsMetadata
      .filter(({ page }) => page.section !== undefined)
      .map(({ page }) => `${page.path}#${page.section}`)
      .filter((anchor) => !existingAnchors.has(anchor))
    expect(broken).toStrictEqual([])
  })
})
