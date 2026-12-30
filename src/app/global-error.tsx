'use client'

import ErrorPage from './error'
import type { ErrorPageProps } from './error'

// Replaces the root layout when that layout itself fails.
const GlobalError = ({ error }: ErrorPageProps) => (
  <html lang='en'>
    <body>
      <ErrorPage error={error} />
    </body>
  </html>
)

export default GlobalError
