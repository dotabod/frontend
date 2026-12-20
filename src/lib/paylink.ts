import crypto from 'node:crypto'

export interface PaylinkToken {
  invoiceId: string
  expiresAt: number
}

export const verifyPaylinkToken = function verifyPaylinkToken(
  invoiceId: string,
  token: string,
): PaylinkToken | null {
  const [signature, expStr] = (token || '').split('.')

  if (!signature || !expStr) {
    return null
  }

  const expiresAt = Number(expStr)
  if (!expiresAt || Date.now() > expiresAt) {
    return null
  }

  const payload = `${invoiceId}|${expStr}`
  const secret = process.env.PAYLINK_SIGNING_SECRET
  if (secret === undefined || secret === '') {
    return null
  }
  const expectedSignature = crypto.createHmac('sha256', secret).update(payload).digest('base64url')

  const actual = Buffer.from(signature)
  const expected = Buffer.from(expectedSignature)
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return null
  }

  return { expiresAt, invoiceId }
}
