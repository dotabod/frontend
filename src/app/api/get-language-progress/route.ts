import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getServerSession } from '@/lib/api/get-server-session'
import { providerReadSignal } from '@/lib/provider-read-signal'

const CROWDIN_API_BASE_URL = 'https://api.crowdin.com/api/v2'
const token = process.env.CROWDIN_TOKEN
const projectId = 564_471
const crowdinResponse = z.object({ data: z.unknown().optional() }).nullish()

const fetchLanguageProgress = async function fetchLanguageProgress() {
  const url = `${CROWDIN_API_BASE_URL}/projects/${projectId}/languages/progress?limit=50`
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal: providerReadSignal(),
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch Crowdin language progress. Status: ${response.status}`)
  }

  return crowdinResponse.parse(await response.json())?.data
}

const fetchProject = async function fetchProject() {
  const url = `${CROWDIN_API_BASE_URL}/projects/${projectId}`
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal: providerReadSignal(),
  })

  if (!response.ok) {
    console.log(await response.text())
    throw new Error(`Failed to fetch Crowdin project. Status: ${response.status}`)
  }

  return crowdinResponse.parse(await response.json())?.data
}

export const GET = async (request: NextRequest): Promise<Response> => {
  const session = await getServerSession(request)

  if (!session?.user || !session.user.id) {
    return new Response(null, { status: 500 })
  }

  try {
    const [languageProgress, project] = await Promise.all([fetchLanguageProgress(), fetchProject()])

    // Set only here, so a failure is never cached.
    return Response.json(
      { languageProgress, project },
      { headers: { 'Cache-Control': 'private, max-age=60, stale-while-revalidate=120' } },
    )
  } catch (error: unknown) {
    captureException(error)
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    )
  }
}
