function checkWidth({ width, documentWidth }) {
  return documentWidth > width ? ['horizontal overflow'] : []
}

export function checkNavigation(state, mobile) {
  const failures = checkWidth(state)
  if (state.expanded !== mobile) failures.push('unexpected mobile menu state')
  for (const href of ['/streamers', '/#pricing', '/blog', '/whats-new', '/gift', '/contact']) {
    for (const region of ['header', 'footer']) {
      if (!state[region].includes(href)) failures.push(`${region} missing ${href}`)
    }
  }
  if (mobile && !state.header.includes('/dashboard'))
    failures.push('mobile menu missing /dashboard')
  return failures
}

export function checkPricing(state) {
  const failures = checkWidth(state)
  if (state.hash !== '#pricing') failures.push('incorrect pricing hash')
  if (!state.titleVisible) failures.push('pricing heading outside viewport')
  if (!state.menuClosed) failures.push('mobile menu stayed open')
  if (state.selected !== 'annual') failures.push('annual billing not selected')
  if (!state.annualPrice) failures.push('annual price missing')
  for (const period of ['monthly', 'annual', 'lifetime']) {
    const label = state.labels.find((item) => item.period === period)
    if (!label || label.left < 0 || label.right > state.width || label.right <= label.left) {
      failures.push(`${period} outside viewport`)
    }
  }
  return failures
}
