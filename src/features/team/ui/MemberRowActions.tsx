'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import type { Membership } from '@/domain'
import { removeMemberFromTeam, setMemberStatus } from '@/features/team/adapters/team.actions'
import {
  memberActionCopy,
  orphanUnitsWarning,
  type MemberStatusAction,
} from '@/features/team/core/member-dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@cbrl/design'
import { Pause, Pencil, Play, UserMinus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function MemberRowActions({
  membership,
  name,
  onEdit,
}: {
  membership: Membership
  name: string
  onEdit: () => void
}) {
  const router = useRouter()
  const [action, setAction] = useState<MemberStatusAction | null>(null)
  const [, startTransition] = useTransition()
  const suspended = membership.status === 'suspended'
  const copy = action ? memberActionCopy(action, suspended, name) : null

  const actions: RowAction[] = [
    { kind: 'button', label: 'Editar', icon: <Pencil />, onClick: onEdit },
    {
      kind: 'button',
      label: suspended ? 'Reativar acesso' : 'Suspender acesso',
      icon: suspended ? <Play /> : <Pause />,
      onClick: () => setAction('suspend'),
    },
    {
      kind: 'button',
      label: 'Remover da equipe',
      icon: <UserMinus />,
      destructive: true,
      onClick: () => setAction('remove'),
    },
  ]

  function confirm(): void {
    const chosen = action
    setAction(null)
    if (!chosen) return
    startTransition(async () => {
      if (chosen === 'remove') {
        const res = await removeMemberFromTeam(membership.userId)
        if (!res.ok) {
          toast.error(res.error)
          return
        }
        toast.success(memberActionCopy(chosen, suspended, name).done)
        const orphan = res.warnings.find((w) => w.kind === 'unit-without-memberOperation')
        if (orphan) toast.warning(orphanUnitsWarning(orphan.unitIds), { duration: 10000 })
      } else {
        const res = await setMemberStatus(membership.userId, suspended ? 'active' : 'suspended')
        if (!res.ok) {
          toast.error(res.error)
          return
        }
        toast.success(memberActionCopy(chosen, suspended, name).done)
      }
      router.refresh()
    })
  }

  return (
    <>
      <RowActions actions={actions} label={`Ações de ${name}`} />
      <AlertDialog open={copy !== null} onOpenChange={(open) => !open && setAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy?.title}</AlertDialogTitle>
            <AlertDialogDescription>{copy?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant={action === 'remove' ? 'destructive' : 'default'}
              onClick={confirm}
            >
              {copy?.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
