import { getCurrentScope } from '@sentry/nextjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GET } from '@/app/api/languages/route'

import { apiRequest } from './api-fixtures'

const read = async (query: Record<string, string>) =>
  await GET(apiRequest(`/api/languages?${new URLSearchParams(query).toString()}`))

describe('languages API', () => {
  const fetchProgress = vi.fn<typeof fetch>()
  const captureException = vi.spyOn(getCurrentScope(), 'captureException')

  beforeEach(() => {
    vi.stubEnv('CROWDIN_TOKEN', 'mock-token')
    vi.stubGlobal('fetch', fetchProgress)
    captureException.mockReturnValue('language-error')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetches language progress successfully', async () => {
    const mockResponse = {
      data: [
        {
          data: {
            approvalProgress: 50,
            translationProgress: 75,
          },
        },
      ],
    }

    // Mock successful fetch response
    fetchProgress.mockResolvedValueOnce(Response.json(mockResponse))

    const res = await read({ languageId: 'test-language', projectId: 'test-project' })

    // Verify fetch was called with correct parameters
    const signal: unknown = expect.any(AbortSignal)
    expect(fetchProgress).toHaveBeenCalledWith(
      'https://api.crowdin.com/api/v2/projects/test-project/languages/test-language/progress?limit=1&offset=0',
      {
        headers: {
          Authorization: 'Bearer mock-token',
        },
        signal,
      },
    )

    // Verify response
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toStrictEqual({
      approvalProgress: 50,
      translationProgress: 75,
    })
  })

  it('handles fetch errors correctly', async () => {
    const mockError = new Error('Fetch error')

    // Mock failed fetch response
    fetchProgress.mockRejectedValueOnce(mockError)

    const res = await read({ languageId: 'test-language', projectId: 'test-project' })

    // Verify error handling
    expect(captureException.mock.calls[0][0]).toBe(mockError)
    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Fetch error' })
  })

  it('handles non-OK fetch responses correctly', async () => {
    // Mock non-OK fetch response
    fetchProgress.mockResolvedValueOnce(new Response(null, { status: 404 }))

    const res = await read({ languageId: 'test-language', projectId: 'test-project' })

    // Verify error handling
    expect(captureException).toHaveBeenCalledOnce()
    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toStrictEqual({
      error: 'Failed to fetch Crowdin language progress. Status: 404',
    })
  })

  it('reports an unexpected Crowdin response', async () => {
    fetchProgress.mockResolvedValueOnce(Response.json({ data: [] }))
    const res = await read({ languageId: 'test-language', projectId: 'test-project' })

    expect(captureException).toHaveBeenCalledOnce()
    expect(res.status).toBe(500)
  })

  it.each<Record<string, string>>([
    {},
    { projectId: 'test-project' },
    { languageId: '../users', projectId: 'test-project' },
  ])('rejects a bad request without reporting it or calling Crowdin (%o)', async (query) => {
    const res = await read(query)

    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toStrictEqual({ error: 'Invalid projectId or languageId' })
    expect(captureException).not.toHaveBeenCalled()
    expect(fetchProgress).not.toHaveBeenCalled()
  })
})
