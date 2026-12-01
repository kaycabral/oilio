'use client'

import {
  cn,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  SHEET_DIALOG_CLASS,
  SheetBar,
  useIsMobile,
} from '@cbrl/design'
import type * as React from 'react'

export function SheetDialogContent({
  title,
  description,
  submitLabel,
  submitDisabled,
  form,
  actions,
  className,
  children,
}: {
  title: string
  description?: React.ReactNode
  submitLabel?: string
  submitDisabled?: boolean
  form?: string
  actions?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  const mobile = useIsMobile()
  if (mobile) {
    return (
      <DialogContent showCloseButton={false} className={SHEET_DIALOG_CLASS}>
        <SheetBar
          title={title}
          description={description}
          closeLabel="Fechar"
          submitLabel={submitLabel}
          submitDisabled={submitDisabled}
          form={form}
          actions={actions}
        />
        <div className="pb-safe min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-8">
          {children}
        </div>
      </DialogContent>
    )
  }
  return (
    <DialogContent className={cn('max-h-[calc(100dvh-2rem)] overflow-y-auto', className)}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description ? <DialogDescription>{description}</DialogDescription> : null}
      </DialogHeader>
      {children}
    </DialogContent>
  )
}
