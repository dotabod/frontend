export interface ProfileJsonLd {
  '@context': string
  '@type': string
  mainEntity: {
    '@type': string
    image?: string
    name: string
    url: string
  }
  url: string
}

export const serializeJsonLd = (data: {
  '@context': string
  '@type': string
  mainEntity: unknown
  url: string
}): string =>
  JSON.stringify(data)
    .replaceAll('&', '\\u0026')
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029')
