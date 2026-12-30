import { beforeEach, describe, expect, it, vi } from 'vitest'

import { apiRequest } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const route = await import('@/app/api/get-language-progress/route')

describe('get-language-progress API', () => {
  const crowdin = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', crowdin)
    return () => {
      vi.unstubAllGlobals()
    }
  })

  it('requires a session before calling Crowdin', async () => {
    getServerSession.mockResolvedValue(null)
    const res = await route.GET(apiRequest('/api/get-language-progress'))

    expect(res.status).toBe(500)
    await expect(res.text()).resolves.toBe('')
    expect(crowdin).not.toHaveBeenCalled()
  })

  it('returns the progress of every language', async () => {
    getServerSession.mockResolvedValue(apiSession({ id: 'owner' }))
    const languageProgress = [{ data: { languageId: 'ru', translationProgress: 64 } }]
    const project = { targetLanguages: [{ id: 'ru', locale: 'ru-RU' }] }
    crowdin
      .mockResolvedValueOnce(Response.json({ data: languageProgress }))
      .mockResolvedValueOnce(Response.json({ data: project }))
    const res = await route.GET(apiRequest('/api/get-language-progress'))

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({ languageProgress, project })
  })
})
