import type { NextApiRequest, NextApiResponse } from 'next'

import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import type { HolidayOfferResponse } from '@/lib/stripe/holiday-offer'
import { createHolidayPreview, holidayBilling } from '@/lib/stripe/holiday-offer-service'

const preview = createHolidayPreview(holidayBilling)

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<HolidayOfferResponse>,
) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    res.status(405).end()
    return
  }

  const offer = await preview(async () => {
    const session = await getServerSession(req, res, authOptions)
    return session?.user ?? null
  }).catch(() => null)
  res.status(200).json({ offer })
}
