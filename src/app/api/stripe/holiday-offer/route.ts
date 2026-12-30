import type { NextRequest } from 'next/server'

import { getServerSession } from '@/lib/api/get-server-session'
import { reportError } from '@/lib/report-error'
import type { HolidayOfferResponse } from '@/lib/stripe/holiday-offer'
import { createHolidayPreview, holidayBilling } from '@/lib/stripe/holiday-offer-service'

const headers = { 'Cache-Control': 'private, no-store' }
const preview = createHolidayPreview(holidayBilling)

export const GET = async (request: NextRequest): Promise<Response> => {
  let offer: HolidayOfferResponse['offer'] = null
  try {
    offer = await preview(async () => {
      const session = await getServerSession(request)
      return session?.user ?? null
    })
  } catch (error) {
    reportError('Holiday offer preview failed', error)
  }
  const body: HolidayOfferResponse = { offer }
  return Response.json(body, { headers })
}

// Next's own 405 has no Allow header, and it would answer HEAD and OPTIONS itself.
const refuse = (): Response =>
  new Response(null, { headers: { ...headers, Allow: 'GET' }, status: 405 })

export {
  refuse as DELETE,
  refuse as HEAD,
  refuse as OPTIONS,
  refuse as PATCH,
  refuse as POST,
  refuse as PUT,
}
