import type { Prisma } from '@prisma/client'
import { z } from 'zod'

export const parseOpenNodeArgs = (args: string[]) => {
  let invoiceId = ''
  let chargeId = ''
  let dryRun = false
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--charge-id' && args[i + 1]) {
      chargeId = args[i + 1]
      i += 1
    } else if (args[i] === '--dry-run') {
      dryRun = true
    } else if (!args[i].startsWith('--')) {
      invoiceId = args[i]
    }
  }

  let lookup: Prisma.OpenNodeChargeWhereUniqueInput | null = null
  if (chargeId !== '') {
    lookup = { openNodeChargeId: chargeId }
  } else if (invoiceId !== '') {
    lookup = { stripeInvoiceId: invoiceId }
  }
  return { chargeId, dryRun, invoiceId, lookup }
}

// Preserve the enumerable fields of legacy JSON values just as an object spread does.
export const paymentMetadata = (metadata: Prisma.JsonValue): Prisma.JsonObject => {
  if (Array.isArray(metadata)) {
    return Object.fromEntries(metadata.entries())
  }
  if (metadata instanceof Object) {
    return metadata
  }
  const text = z.string().safeParse(metadata)
  return text.success ? Object.fromEntries(Object.entries(text.data)) : {}
}
