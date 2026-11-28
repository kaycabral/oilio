'use client'

import './globals.css'

import { GlobalError as GlobalErrorScreen } from '@cbrl/next/pages'
import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <GlobalErrorScreen
      reset={reset}
      description="Ocorreu um erro inesperado. Verifique sua conexão e recarregue a página."
    />
  )
}
