import flags from '@/generated/flags.json'

const codes = new Set(flags.codes)

export const CountryFlag = ({ code, fallback }: { code: string; fallback?: string }) => {
  const country = code.toUpperCase()
  if (!codes.has(country)) {
    return fallback
  }

  // A background stays blank if the file fails to load. An <img> would put a broken image
  // icon on the stream. The bottom 1.5px of the file is blank, see scripts/generate-flags.mjs.
  return (
    <div
      style={{
        background: `url(${flags.path}/${country}.svg) 0 0 / 100% 100% no-repeat`,
        height: '1.5rem',
        marginBottom: '-0.09375rem',
        width: '1.875rem',
      }}
    />
  )
}
