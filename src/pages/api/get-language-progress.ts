import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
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

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)

  if (req.method !== 'GET') {
    res.status(500).end()
    return
  }

  if (!session?.user || !session.user.id) {
    res.status(500).end()
    return
  }

  try {
    const [languageProgress, project] = await Promise.all([fetchLanguageProgress(), fetchProject()])

    // Set only here, so a failure is never cached.
    res.setHeader('Cache-Control', 'private, max-age=60, stale-while-revalidate=120')
    res.status(200).json({
      languageProgress,
      project,
    })
  } catch (error: unknown) {
    captureException(error)
    res.status(500).json({ error: error instanceof Error ? error.message : String(error) })
  }
}

export default withMethods(['GET'], handler)
