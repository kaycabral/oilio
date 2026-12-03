'use client'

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
  Button,
} from '@cbrl/design'
import { useState } from 'react'
import { toast } from 'sonner'

export function MemberStatusActions({
  membership,
  name,
  disabled,
  onError,
  onDone,
  run,
}: {
  membership: Membership
  name: string
  disabled: boolean
  onError: (message: string) => void
  onDone: () => void
  run: (work: () => Promise<void>) => void
}) {
  const [action, setAction] = useState<MemberStatusAction | null>(null)
  const suspended = membership.status === 'suspended'
  const copy = action ? memberActionCopy(action, suspended, name) : null

  function confirm(): void {
    const chosen = action
    setAction(null)
    if (!chosen) return
    run(async () => {
      if (chosen === 'remove') {
        const res = await removeMemberFromTeam(membership.userId)
        if (!res.ok) {
          onError(res.error)
          return
        }
        toast.success(memberActionCopy(chosen, suspended, name).done)
        const orphan = res.warnings.find((w) => w.kind === 'unit-without-memberOperation')
        if (orphan) toast.warning(orphanUnitsWarning(orphan.unitIds), { duration: 10000 })
      } else {
        const res = await setMemberStatus(membership.userId, suspended ? 'active' : 'suspended')
        if (!res.ok) {
          onError(res.error)
          return
        }
        toast.success(memberActionCopy(chosen, suspended, name).done)
      }
      onDone()
    })
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => setAction('suspend')}
        >
          {suspended ? 'Reativar acesso' : 'Suspender acesso'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive"
          disabled={disabled}
          onClick={() => setAction('remove')}
        >
          Remover da equipe
        </Button>
      </div>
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
