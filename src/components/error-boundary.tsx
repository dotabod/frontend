import { captureReactException, withScope } from '@sentry/react'
import { Button } from 'antd'
import { usePathname } from 'next/navigation'
import { Component } from 'react'
import type { ErrorInfo, ReactElement, ReactNode } from 'react'

import { ReloadOverlay } from '@/components/Overlay/overlay-error'
import { isOverlayPath } from '@/lib/overlay-path'

interface Props {
  children: ReactNode
  fallback?: ReactElement
  onError?: (error: Error, errorInfo: ErrorInfo) => void
}

interface State {
  failed: boolean
}

export const ErrorFallback = ({
  onReset: handleReset,
  retrying,
}: {
  onReset: () => void
  retrying?: boolean
}) => (
  <div className='rounded-lg border border-red-800 bg-red-950/40 p-5 text-sm text-red-200 shadow-lg'>
    <h3 className='font-medium text-red-200'>Something went wrong</h3>
    <p className='mt-2 text-red-200/80'>
      This section couldn&apos;t load. The rest of the page should still work.
    </p>
    <Button onClick={handleReset} loading={retrying} size='small' className='mt-3'>
      Try again
    </Button>
  </div>
)

const DefaultFallback = ({ onReset: handleReset }: { onReset: () => void }) => {
  if (isOverlayPath(usePathname())) {
    return <ReloadOverlay />
  }
  return <ErrorFallback onReset={handleReset} />
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError(error: Error): State {
    // Next marks redirect(), notFound() and errors the server already reported with a digest. Its
    // own boundaries, further up, turn those into the right page. Throwing here skips the report.
    if (error instanceof Error && 'digest' in error) {
      throw error
    }
    return { failed: true }
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    withScope((scope) => {
      scope.setTag('feature', 'error-boundary')
      captureReactException(error, errorInfo, {
        mechanism: { handled: true, type: 'auto.function.react.error_boundary' },
      })
    })
    this.props.onError?.(error, errorInfo)
  }

  private readonly handleReset = () => {
    // oxlint-disable-next-line react/no-set-state -- Only a class can be an error boundary, and this is how one keeps state.
    this.setState({ failed: false })
  }

  // oxlint-disable-next-line typescript/promise-function-async -- React calls render itself and needs the children as they are.
  override render() {
    const { children, fallback } = this.props
    if (this.state.failed) {
      return fallback ?? <DefaultFallback onReset={this.handleReset} />
    }
    return children
  }
}

export default ErrorBoundary
