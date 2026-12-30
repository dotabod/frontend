'use client'

import { captureException } from '@sentry/nextjs'
import NextError from 'next/error'
import { useEffect } from 'react'

export interface ErrorPageProps {
  error: Error & { digest?: string }
}

const ErrorPage = ({ error }: ErrorPageProps) => {
  useEffect(() => {
    // A digest marks an error from the server, which onRequestError has already reported.
    if (error.digest === undefined) {
      captureException(error)
    }
  }, [error])

  return (
    <>
      <title>500: Internal Server Error</title>
      <NextError statusCode={500} />
    </>
  )
}

export default ErrorPage
