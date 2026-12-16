import type { CSSProperties } from 'react'

// The feed sends percentages of the map, whereas translate(%) uses the moving
// element itself. Resolve against the nearest size container, including on
// resize, without reading layout on each socket event. Older OBS builds still
// understand percentage offsets.
const supportsMapUnits = globalThis.CSS?.supports?.('width', '1cqw') ?? false

export const movingPosition = (
  x: number | string,
  y: number | string,
  heading?: number,
  mapUnits = supportsMapUnits,
): CSSProperties => {
  const angle = Number.isFinite(heading) ? heading : 45
  const rotation = heading === undefined ? undefined : `rotate(${angle}deg)`
  let translation: string
  if (Number.isFinite(x) && Number.isFinite(y)) {
    translation = `translate(${x}px, ${-Number(y)}px)`
  } else if (mapUnits && String(x).endsWith('%') && String(y).endsWith('%')) {
    translation = `translate(${Number(String(x).slice(0, -1))}cqw, ${-Number(String(y).slice(0, -1))}cqh)`
  } else {
    return { bottom: y, left: x, transform: rotation }
  }
  return { transform: rotation === undefined ? translation : `${translation} ${rotation}` }
}
