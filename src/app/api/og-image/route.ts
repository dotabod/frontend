export const GET = (): Response =>
  Response.json({ error: 'OG image generation endpoint has been disabled.' }, { status: 410 })
