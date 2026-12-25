import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createApiMocks } from './api-fixtures'
import { apiSession, getServerSession } from './session-fixture'

const { default: handler } = await import('@/pages/api/get-language-progress')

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
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)

    expect(res.statusCode).toBe(500)
    expect(res._getData()).toBe('')
    expect(crowdin).not.toHaveBeenCalled()
  })

  it('returns the progress of every language', async () => {
    getServerSession.mockResolvedValue(apiSession({ id: 'owner' }))
    const languageProgress = [{ data: { languageId: 'ru', translationProgress: 64 } }]
    const project = { targetLanguages: [{ id: 'ru', locale: 'ru-RU' }] }
    crowdin
      .mockResolvedValueOnce(Response.json({ data: languageProgress }))
      .mockResolvedValueOnce(Response.json({ data: project }))
    const { req, res } = createApiMocks({ method: 'GET' })
    await handler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({ languageProgress, project })
  })
})
