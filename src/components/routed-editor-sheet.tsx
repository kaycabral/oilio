'use client'

import { toRoute } from '@/shared/routes'
import { RoutedEditorSheet as DesignRoutedEditorSheet } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import * as React from 'react'

const EditorSheetPendingContext = React.createContext<(pending: boolean) => void>(() => undefined)

export function useEditorSheetPending(pending: boolean): void {
  const report = React.useContext(EditorSheetPendingContext)
  React.useEffect(() => {
    report(pending)
    return () => report(false)
  }, [report, pending])
}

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
  const [pending, setPending] = React.useState(false)
  return (
    <EditorSheetPendingContext.Provider value={setPending}>
      <DesignRoutedEditorSheet
        title={title}
        onClose={() => router.push(toRoute(closeHref))}
        closeLabel="Cancelar"
        submit={{ label: submitLabel, form: formId, pending }}
      >
        {children}
      </DesignRoutedEditorSheet>
    </EditorSheetPendingContext.Provider>
  )
}
