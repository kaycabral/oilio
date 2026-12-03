'use client'

import {
  ActionSheet,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useIsMobile,
  type ActionSheetAction,
} from '@cbrl/design'
import { MoreHorizontal } from 'lucide-react'
import type { Route } from 'next'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'

import { ConfirmDeleteDialog, type ConfirmDeleteProps } from './destructive/DeleteAction'

export type RowAction =
  | { kind: 'link'; label: string; href: Route; icon?: ReactNode }
  | {
      kind: 'button'
      label: string
      onClick: () => void
      icon?: ReactNode
      destructive?: boolean
    }
  | ({
      kind: 'delete'
      label?: string
      icon?: ReactNode
      disabled?: boolean
      disabledReason?: string
    } & ConfirmDeleteProps)

export function RowActions({ actions, label = 'Ações' }: { actions: RowAction[]; label?: string }) {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const isMobile = useIsMobile()
  const del = actions.find((a): a is Extract<RowAction, { kind: 'delete' }> => a.kind === 'delete')

  if (actions.length === 0) return null

  const confirm = del ? (
    <ConfirmDeleteDialog
      open={deleteOpen}
      onOpenChange={setDeleteOpen}
      action={del.action}
      title={del.title}
      description={del.description}
      confirmLabel={del.confirmLabel}
      confirmText={del.confirmText}
      loadImpact={del.loadImpact}
      onDeleted={del.onDeleted}
    />
  ) : null

  if (isMobile) {
    return (
      <>
        <RowActionsSheet actions={actions} label={label} onDelete={() => setDeleteOpen(true)} />
        {confirm}
      </>
    )
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={label}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {actions.map((a, i) => {
            if (a.kind === 'link') {
              return (
                <DropdownMenuItem key={i} asChild>
                  <Link href={a.href}>
                    {a.icon}
                    {a.label}
                  </Link>
                </DropdownMenuItem>
              )
            }
            if (a.kind === 'button') {
              return (
                <DropdownMenuItem
                  key={i}
                  onClick={a.onClick}
                  variant={a.destructive ? 'destructive' : 'default'}
                >
                  {a.icon}
                  {a.label}
                </DropdownMenuItem>
              )
            }
            return (
              <DropdownMenuItem
                key={i}
                variant="destructive"
                disabled={a.disabled}
                title={a.disabled ? a.disabledReason : undefined}
                onSelect={(e) => {
                  e.preventDefault()
                  if (!a.disabled) setDeleteOpen(true)
                }}
              >
                {a.icon}
                {a.label ?? 'Excluir'}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirm}
    </>
  )
}

function RowActionsSheet({
  actions,
  label,
  onDelete,
}: {
  actions: RowAction[]
  label: string
  onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const sheetActions: ActionSheetAction[] = actions.map((a) => {
    if (a.kind === 'link') {
      return { label: a.label, icon: a.icon, onSelect: () => router.push(a.href) }
    }
    if (a.kind === 'button') {
      return { label: a.label, icon: a.icon, destructive: a.destructive, onSelect: a.onClick }
    }
    return {
      label: a.label ?? 'Excluir',
      icon: a.icon,
      destructive: true,
      disabled: a.disabled,
      onSelect: onDelete,
    }
  })
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        <MoreHorizontal />
      </Button>
      <ActionSheet
        open={open}
        onOpenChange={setOpen}
        title={label}
        actions={sheetActions}
        cancelLabel="Cancelar"
      />
    </>
  )
}
