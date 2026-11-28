'use client'

import { ErrorPage } from '@cbrl/next/pages'
import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  const isNetworkError = error.message.includes('Failed to fetch')

  return (
    <ErrorPage
      reset={reset}
      homeHref="/dashboard"
      homeLabel="Ir para o painel"
      title="Algo deu errado"
      description={
        isNetworkError
          ? 'Não foi possível carregar esta tela. Verifique sua conexão e tente novamente — sua última ação pode já ter sido salva.'
          : 'Ocorreu um erro inesperado ao carregar esta tela.'
      }
    />
  )
}
