import { setTimeout as delay } from 'node:timers/promises'

import { Suspense } from 'react'

const LateHtml = async () => {
  await delay(1)
  return <span hidden />
}

/**
 * vinext writes out the data React needs only when more HTML follows. When part of that data is
 * still being read, this late bit of HTML lets the rest reach the browser. Without it the
 * dashboard stays blank until the slowest part is ready.
 */
export const FlushPageData = () => (
  <Suspense>
    <LateHtml />
  </Suspense>
)
