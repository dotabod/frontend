import axios from 'axios'
import retry from 'retry'
import { z } from 'zod'

const openDotaMatchResponseSchema = z.object({
  dire_score: z.number().nullish(),
  lobby_type: z.number().nullish(),
  players: z
    .array(
      z.object({
        assists: z.number().nullish(),
        deaths: z.number().nullish(),
        hero_id: z.number(),
        kills: z.number().nullish(),
      }),
    )
    .nullish(),
  radiant_score: z.number().nullish(),
  radiant_win: z.boolean().nullish(),
})

const parseJobResponseSchema = z.object({
  job: z
    .object({
      jobId: z.number().optional(),
    })
    .nullish(),
})

const parseJobStatusResponseSchema = z.object({
  status: z.string().nullish(),
})

// Define a proper type for match data
interface MatchData {
  matchId: string
  radiantWin: boolean | null
  lobbyType: number | null
  radiantScore: number
  direScore: number
  kills: number
  deaths: number
  assists: number
}

interface OpenDotaPlayer {
  assists?: number | null
  deaths?: number | null
  hero_id: number
  kills?: number | null
}

interface ParsedOpenDotaMatch {
  dire_score?: number | null
  lobby_type?: number | null
  players: OpenDotaPlayer[]
  radiant_score?: number | null
  radiant_win?: boolean | null
}

const REQUEST_TIMEOUT_MS = 15 * 1000
const PARSE_RETRY_WINDOW_MS = 2 * 60 * 1000

// An OBS source can stay loaded for weeks. Keep recent matches, not the entire session.
const MAX_CACHED_MATCHES = 64
const JOB_CACHE_MS = 5 * 60 * 1000
const parsedMatchCache = new Map<string, ParsedOpenDotaMatch>()
const matchRequestCache = new Map<string, Promise<ParsedOpenDotaMatch>>()
const jobRequestCache = new Map<string, Promise<number>>()
const jobStatusCache = new Map<number, Promise<boolean>>()

const compactMatch = function compactMatch(
  match: z.infer<typeof openDotaMatchResponseSchema>,
): ParsedOpenDotaMatch {
  return {
    dire_score: match.dire_score,
    lobby_type: match.lobby_type,
    players: (match.players ?? []).map((player) => ({
      assists: player.assists,
      deaths: player.deaths,
      hero_id: player.hero_id,
      kills: player.kills,
    })),
    radiant_score: match.radiant_score,
    radiant_win: match.radiant_win,
  }
}

const waitForRetry = async (delay: number) => {
  // OBS embeds Chromium. The scheduler API predates Promise.withResolvers there.
  if (typeof scheduler !== 'undefined') {
    await scheduler.postTask(() => null, { delay })
    return
  }
  const { promise, resolve } = Promise.withResolvers()
  setTimeout(resolve, delay)
  await promise
}

const requestWithRetries = async <Result,>(
  minTimeout: number,
  request: () => Promise<Result>,
): Promise<Result> => {
  const delays = retry.timeouts({ factor: 3, maxTimeout: 60_000, minTimeout, retries: 8 })
  const started = Date.now()
  const attempt = async (index: number): Promise<Result> => {
    try {
      return await request()
    } catch (error) {
      const delay = delays.at(index)
      if (delay === undefined || Date.now() - started >= PARSE_RETRY_WINDOW_MS) {
        throw error
      }
      await waitForRetry(delay)
      return await attempt(index + 1)
    }
  }
  return await attempt(0)
}

// Share in-flight parse requests. Only successful jobs stay cached for five minutes.
// A failed request must not leave a timer that evicts a subsequent successful one.
const cachedJobRequest = async <Key, Result>(
  cache: Map<Key, Promise<Result>>,
  key: Key,
  request: () => Promise<Result>,
): Promise<Result> => {
  const pending = cache.get(key)
  if (pending) {
    return await pending
  }
  const promise = request()
  cache.set(key, promise)
  try {
    const result = await promise
    setTimeout(() => {
      cache.delete(key)
    }, JOB_CACHE_MS)
    return result
  } catch (error) {
    cache.delete(key)
    throw error
  }
}

const createJob = async (matchId: string) =>
  await cachedJobRequest(
    jobRequestCache,
    matchId,
    async () =>
      await requestWithRetries(1000, async () => {
        const response = await axios.post<unknown>(
          `https://api.opendota.com/api/request/${matchId}`,
          undefined,
          { timeout: REQUEST_TIMEOUT_MS },
        )
        const jobId = parseJobResponseSchema.parse(response.data).job?.jobId
        if (jobId === undefined) {
          throw new Error('Match not ready to be parsed')
        }
        return jobId
      }),
  )

const getJobStatus = async (jobId: number) =>
  await cachedJobRequest(jobStatusCache, jobId, async () => {
    const status = await requestWithRetries(2000, async () => {
      const response = await axios.get<unknown>(`https://api.opendota.com/api/request/${jobId}`, {
        timeout: REQUEST_TIMEOUT_MS,
      })
      const job = parseJobStatusResponseSchema.parse(response.data)
      if (job.status === 'processing' || job.status === 'queued') {
        throw new Error('Job still in progress')
      }
      return job.status
    })

    if (status !== 'completed') {
      throw new Error(`Job not finished or has unexpected status: ${status}`)
    }
    return true
  })

const fetchOpenDotaMatch = async function fetchOpenDotaMatch(
  matchId: string,
): Promise<ParsedOpenDotaMatch> {
  const matchUrl = `https://api.opendota.com/api/matches/${matchId}`
  const initialResponse = await axios.get<unknown>(matchUrl, {
    timeout: REQUEST_TIMEOUT_MS,
  })
  const initialMatch = openDotaMatchResponseSchema.parse(initialResponse.data)

  if (Array.isArray(initialMatch.players)) {
    return compactMatch(initialMatch)
  }

  console.log(`[MMR] Match ${matchId} data incomplete, attempting to request parsing`)

  try {
    const jobId = await createJob(matchId)
    await getJobStatus(jobId)
    const parsedResponse = await axios.get<unknown>(matchUrl, {
      timeout: REQUEST_TIMEOUT_MS,
    })
    const parsedMatch = openDotaMatchResponseSchema.parse(parsedResponse.data)

    if (!Array.isArray(parsedMatch.players)) {
      throw new TypeError(`Match ${matchId} is still incomplete after parsing completed`)
    }

    return compactMatch(parsedMatch)
  } catch (error) {
    console.error(`[MMR] Failed to parse match ${matchId}:`, error)
    throw new Error(`Match ${matchId} not available or not ready to be parsed`, {
      cause: error,
    })
  }
}

const getOpenDotaMatch = async function getOpenDotaMatch(
  matchId: string,
): Promise<ParsedOpenDotaMatch> {
  const cachedMatch = parsedMatchCache.get(matchId)
  if (cachedMatch) {
    return cachedMatch
  }

  const pendingRequest = matchRequestCache.get(matchId)
  if (pendingRequest) {
    console.log(`[MMR] Using existing match request for matchId: ${matchId}`)
    return await pendingRequest
  }

  const request = fetchOpenDotaMatch(matchId)
  matchRequestCache.set(matchId, request)

  try {
    const match = await request
    if (parsedMatchCache.size >= MAX_CACHED_MATCHES) {
      const oldest = parsedMatchCache.keys().next()
      if (oldest.done !== true) {
        parsedMatchCache.delete(oldest.value)
      }
    }
    parsedMatchCache.set(matchId, match)
    return match
  } finally {
    if (matchRequestCache.get(matchId) === request) {
      matchRequestCache.delete(matchId)
    }
  }
}

export const getMatchData = async function getMatchData(
  matchId: string,
  heroId: number,
): Promise<MatchData> {
  try {
    const opendotaMatch = await getOpenDotaMatch(matchId)
    const hasRadiantResult =
      opendotaMatch.radiant_win !== undefined && opendotaMatch.radiant_win !== null
    const moreData = {
      assists: 0,
      deaths: 0,
      direScore: hasRadiantResult ? (opendotaMatch.dire_score ?? 0) : 0,
      kills: 0,
      radiantScore: hasRadiantResult ? (opendotaMatch.radiant_score ?? 0) : 0,
    }

    if (heroId !== 0) {
      const matchedPlayer = opendotaMatch.players.find((candidate) => candidate.hero_id === heroId)
      if (matchedPlayer) {
        moreData.kills = matchedPlayer.kills ?? 0
        moreData.deaths = matchedPlayer.deaths ?? 0
        moreData.assists = matchedPlayer.assists ?? 0
      }
    }

    return {
      lobbyType: opendotaMatch.lobby_type ?? null,
      matchId,
      radiantWin: opendotaMatch.radiant_win ?? null,
      ...moreData,
    }
  } catch (error) {
    console.error(`[MMR] Error fetching match ${matchId}:`, error)
    throw new Error(`Failed to fetch match data for ${matchId}`, { cause: error })
  }
}
