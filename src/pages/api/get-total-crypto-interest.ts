import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'

import { withMethods } from '@/lib/api-middlewares/with-methods'
import prisma from '@/lib/db'

const getTotalCryptoInterest = async function getTotalCryptoInterest() {
  try {
    // Get all settings with crypto interest data where interested is true
    const cryptoInterestSettings = await prisma.setting.count({
      where: {
        key: 'crypto_payment_interest',
        value: {
          equals: true,
          path: ['interested'],
        },
      },
    })

    // Calculate total interest from all users
    const totalInterest = cryptoInterestSettings

    return { totalInterest, userCount: cryptoInterestSettings }
  } catch (error: unknown) {
    captureException(error)
    return { totalInterest: 0, userCount: 0 }
  }
}

const handler = async function handler(_req: NextApiRequest, res: NextApiResponse) {
  try {
    const { totalInterest, userCount } = await getTotalCryptoInterest()

    res.status(200).json({
      totalInterest,
      userCount,
    })
  } catch (error: unknown) {
    captureException(error)
    res.status(500).json({ error: error instanceof Error ? error.message : String(error) })
  }
}

export default withMethods(['GET'], handler)
