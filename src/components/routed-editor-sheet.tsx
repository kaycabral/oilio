'use client'

import { toRoute } from '@/shared/routes'
import { Dialog, DialogContent, SHEET_DIALOG_CLASS, SheetBar, useIsMobile } from '@cbrl/design'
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
  const mobile = useIsMobile()
  const router = useRouter()
  if (!mobile) return children
  const close = () => router.push(toRoute(closeHref))
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent showCloseButton={false} className={SHEET_DIALOG_CLASS}>
        <SheetBar
          title={title}
          closeLabel="Fechar"
          onClose={close}
          submitLabel={submitLabel}
          form={formId}
        />
        <div className="pb-safe min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-8">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  )
}
