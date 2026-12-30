/**
 * vinext streams page tags into <body> for a request without a User-Agent, whatever
 * htmlLimitedBots says, and the page caches then give that copy to everyone. So name it.
 */
export const nameUserAgent = (request: Request) => {
  const agent = request.headers.get('user-agent') ?? ''
  if (!['GET', 'HEAD'].includes(request.method) || agent !== '') {
    return request
  }
  const named = new Request(request)
  named.headers.set('user-agent', 'unknown')
  return named
}
