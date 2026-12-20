import { ErrorBoundary as SentryBoundary } from '@sentry/react'
import { Button } from 'antd'
import type { ErrorInfo, ReactElement, ReactNode } from 'react'

interface Props {
  children: ReactNode
  fallback?: ReactElement
  onError?: (error: Error, errorInfo: ErrorInfo) => void
}

const ErrorFallback = ({ resetError: handleReset }: { resetError: () => void }) => (
  <div className='rounded-lg border border-red-800 bg-red-950/40 p-5 text-sm text-red-200 shadow-lg'>
    <h3 className='font-medium text-red-200'>Something went wrong</h3>
    <p className='mt-2 text-red-200/80'>
      This section couldn&apos;t load. The rest of the page should still work.
    </p>
    <Button onClick={handleReset} size='small' className='mt-3'>
      Try again
    </Button>
  </div>
)

const ErrorBoundary = ({ children, fallback, onError }: Props) => (
  <SentryBoundary
    beforeCapture={(scope) => {
      scope.setTag('feature', 'error-boundary')
    }}
    onError={(error, componentStack) => {
      if (error instanceof Error) {
        onError?.(error, { componentStack })
      }
    }}
    fallback={fallback ?? ErrorFallback}
  >
    {children}
  </SentryBoundary>
)

export default ErrorBoundary
