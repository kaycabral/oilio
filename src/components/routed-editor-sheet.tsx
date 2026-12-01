'use client'

import { toRoute } from '@/shared/routes'
import { RoutedEditorSheet as DesignRoutedEditorSheet } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import type * as React from 'react'

export function RoutedEditorSheet({
  title,
  closeHref,
  formId,
  submitLabel,
  children,
}: {
  title: string
  closeHref: string
  formId: string
  submitLabel: string
  children: React.ReactNode
}) {
  const router = useRouter()
  return (
    <DesignRoutedEditorSheet
      title={title}
      onClose={() => router.push(toRoute(closeHref))}
      closeLabel="Fechar"
      submit={{ label: submitLabel, form: formId }}
    >
      {children}
    </DesignRoutedEditorSheet>
  )
}
