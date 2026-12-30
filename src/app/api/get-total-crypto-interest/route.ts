import { captureException } from '@sentry/nextjs'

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

export const GET = async (): Promise<Response> => {
  try {
    const { totalInterest, userCount } = await getTotalCryptoInterest()

    return Response.json({
      totalInterest,
      userCount,
    })
  } catch (error: unknown) {
    captureException(error)
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    )
  }
}
