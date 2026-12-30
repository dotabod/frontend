import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { readQuery } from '@/lib/api/request'
import { providerReadSignal } from '@/lib/provider-read-signal'

const CROWDIN_API_BASE_URL = 'https://api.crowdin.com/api/v2'
const CROWDIN_PATH_SEGMENT_PATTERN = /^[a-z0-9_-]+$/iu
const crowdinPathSegmentSchema = z.string().regex(CROWDIN_PATH_SEGMENT_PATTERN)
const crowdinQuerySchema = z.object({
  languageId: crowdinPathSegmentSchema,
  projectId: crowdinPathSegmentSchema,
})
const crowdinLanguageProgressResponseSchema = z.object({
  data: z.array(z.object({ data: z.record(z.string(), z.unknown()) })).min(1),
})

const encodeCrowdinPathSegment = function encodeCrowdinPathSegment(
  value: z.infer<typeof crowdinPathSegmentSchema>,
): string {
  return encodeURIComponent(value)
}

const fetchLanguageProgress = async function fetchLanguageProgress(
  projectId: string,
  languageId: string,
  token: string | undefined,
) {
  const url = `${CROWDIN_API_BASE_URL}/projects/${encodeCrowdinPathSegment(projectId)}/languages/${encodeCrowdinPathSegment(languageId)}/progress?limit=1&offset=0`
  console.log(`Fetching language progress from ${url} ...`)
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal: providerReadSignal(),
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch Crowdin language progress. Status: ${response.status}`)
  }

  const data = crowdinLanguageProgressResponseSchema.parse(await response.json())
  return data.data[0].data
}

export const GET = async (request: NextRequest): Promise<Response> => {
  // Scanners call this without parameters. That is their mistake, so it isn't reported.
  const query = crowdinQuerySchema.safeParse(readQuery(request))
  if (!query.success) {
    return Response.json({ error: 'Invalid projectId or languageId' }, { status: 400 })
  }

  // Retrieve the Crowdin token from your Next.js environment
  const token = process.env.CROWDIN_TOKEN

  try {
    const { projectId, languageId } = query.data
    const languageProgress = await fetchLanguageProgress(projectId, languageId, token)

    return Response.json({ ...languageProgress })
  } catch (error: unknown) {
    captureException(error)
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    )
  }
}
