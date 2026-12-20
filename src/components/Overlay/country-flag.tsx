import { createElement, lazy } from 'react'

// The flag pack includes every country's SVG. Load it only for a visible flag.
export const CountryFlag = lazy(async () => {
  const flags = await import('mantine-flagpack')
  const byCode = new Map(Object.entries(flags))
  const renderFlag = ({ code, fallback }: { code: string; fallback?: string }) => {
    const Flag = byCode.get(`${code.toUpperCase()}Flag`)
    return Flag === undefined ? (fallback ?? null) : createElement(Flag, { radius: 2, w: 30 })
  }
  return { default: renderFlag }
})
