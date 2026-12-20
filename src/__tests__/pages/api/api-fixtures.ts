import type { NextApiRequest, NextApiResponse } from 'next'
import { createMocks } from 'node-mocks-http'

// The package defaults to Express. Next handlers use a different request/response pair.
export const createApiMocks = createMocks<NextApiRequest, NextApiResponse>
