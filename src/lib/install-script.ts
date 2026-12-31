export const createInstallResponse = (request: Request, script: string): Response => {
  const host = request.headers.get('host') ?? new URL(request.url).host
  return new Response(script.replaceAll('/dotabod.com', `/${host}`), {
    headers: {
      'Cache-Control': 'private, no-cache, no-store, must-revalidate',
      'Content-Disposition': 'attachment; filename=install.ps1',
      // The Worker answers this without running next.config.mjs, so repeat its security headers.
      'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
      'Content-Type': 'application/octet-stream',
      Expires: '0',
      Pragma: 'no-cache',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Strict-Transport-Security': 'max-age=2592000',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
