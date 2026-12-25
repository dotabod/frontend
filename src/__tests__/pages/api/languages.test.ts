import { getCurrentScope } from '@sentry/nextjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import handler from '@/pages/api/languages'

import { createApiMocks } from './api-fixtures'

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

    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        languageId: 'test-language',
        projectId: 'test-project',
      },
    })

    await handler(req, res)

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
    expect(res.statusCode).toBe(200)
    expect(res._getJSONData()).toStrictEqual({
      approvalProgress: 50,
      translationProgress: 75,
    })
  })

  it('handles fetch errors correctly', async () => {
    const mockError = new Error('Fetch error')

    // Mock failed fetch response
    fetchProgress.mockRejectedValueOnce(mockError)

    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        languageId: 'test-language',
        projectId: 'test-project',
      },
    })

    await handler(req, res)

    // Verify error handling
    expect(captureException.mock.calls[0][0]).toBe(mockError)
    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({ error: 'Fetch error' })
  })

  it('handles non-OK fetch responses correctly', async () => {
    // Mock non-OK fetch response
    fetchProgress.mockResolvedValueOnce(new Response(null, { status: 404 }))

    const { req, res } = createApiMocks({
      method: 'GET',
      query: {
        languageId: 'test-language',
        projectId: 'test-project',
      },
    })

    await handler(req, res)

    // Verify error handling
    expect(captureException).toHaveBeenCalledOnce()
    expect(res.statusCode).toBe(500)
    expect(res._getJSONData()).toStrictEqual({
      error: 'Failed to fetch Crowdin language progress. Status: 404',
    })
  })

  it('reports an unexpected Crowdin response', async () => {
    fetchProgress.mockResolvedValueOnce(Response.json({ data: [] }))
    const { req, res } = createApiMocks({
      method: 'GET',
      query: { languageId: 'test-language', projectId: 'test-project' },
    })

    await handler(req, res)

    expect(captureException).toHaveBeenCalledOnce()
    expect(res.statusCode).toBe(500)
  })

  it.each([
    {},
    { projectId: 'test-project' },
    { languageId: '../users', projectId: 'test-project' },
  ])('rejects a bad request without reporting it or calling Crowdin (%o)', async (query) => {
    const { req, res } = createApiMocks({ method: 'GET', query })

    await handler(req, res)

    expect(res.statusCode).toBe(400)
    expect(res._getJSONData()).toStrictEqual({ error: 'Invalid projectId or languageId' })
    expect(captureException).not.toHaveBeenCalled()
    expect(fetchProgress).not.toHaveBeenCalled()
  })
})
