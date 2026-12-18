'use client'

import { BlocksSection } from '@/features/agenda/ui/BlocksSection'
import {
  loadMemberBlocks,
  type MemberBlocksResult,
} from '@/features/team/adapters/member-blocks.actions'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FieldError,
  Typography,
} from '@cbrl/design'
import { useCallback, useEffect, useState } from 'react'

export function MemberBlocksDialog({
  userId,
  displayName,
  open,
  onOpenChange,
}: {
  userId: string
  displayName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [result, setResult] = useState<MemberBlocksResult | null>(null)

  const reload = useCallback(() => {
    void loadMemberBlocks(userId).then(setResult)
  }, [userId])

  useEffect(() => {
    if (open) reload()
  }, [open, reload])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Folgas e bloqueios</DialogTitle>
          <DialogDescription>{displayName}</DialogDescription>
        </DialogHeader>
        <MemberBlocksBody result={result} displayName={displayName} onChanged={reload} />
      </DialogContent>
    </Dialog>
  )
}

function MemberBlocksBody({
  result,
  displayName,
  onChanged,
}: {
  result: MemberBlocksResult | null
  displayName: string
  onChanged: () => void
}) {
  if (result === null) return <Typography variant="muted">Carregando…</Typography>
  if (!result.ok) return <FieldError>{result.error}</FieldError>
  return (
    <BlocksSection
      owner={{
        scope: 'member_operator',
        memberOperationId: result.data.memberOperationId,
        units: result.data.units,
      }}
      blocks={result.data.blocks}
      orgTimezone={result.data.orgTimezone}
      canManage={result.data.canManage}
      title={displayName}
      description="Ausências recorrentes (folga) ou pontuais. Bloqueiam só a coluna deste profissional na agenda."
      onChanged={onChanged}
    />
  )
}
