'use client'

import { isUnitPubliclyLive } from '@/domain'
import { useOrg } from '@/shared/org/org-context'
import { resolveBaseUrlClient } from '@/shared/site-url-client'
import {
  Button,
  Dialog,
  DialogTrigger,
  SegmentedControl,
  SegmentedControlItem,
  SheetDialogContent,
} from '@cbrl/design'
import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { ClientInviteForm } from './ClientInviteForm'
import { WalkInCustomerForm } from './WalkInCustomerForm'

export function ClientInviteDialog({
  trigger,
  open: controlledOpen,
  onOpenChange,
}: {
  trigger?: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [ownOpen, setOwnOpen] = useState(false)
  const controlled = controlledOpen !== undefined
  const open = controlled ? controlledOpen : ownOpen
  const setOpen = onOpenChange ?? setOwnOpen
  const { org, user, units, activeUnitId } = useOrg()

  const activeUnit = units.find((u) => u.id === activeUnitId) ?? null
  const canInvite = activeUnit !== null && isUnitPubliclyLive(activeUnit)
  const [mode, setMode] = useState<'invite' | 'walk-in' | null>(null)
  const effectiveMode = mode ?? (canInvite ? 'invite' : 'walk-in')

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {controlled && trigger === undefined ? null : (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button>
              <UserPlus className="h-4 w-4" />
              Novo cliente
            </Button>
          )}
        </DialogTrigger>
      )}
      <SheetDialogContent
        title="Novo cliente"
        description={
          effectiveMode === 'invite'
            ? `O convite é para a unidade ${activeUnit?.name ?? 'ativa'}. Informe o WhatsApp do cliente — ele faz o próprio cadastro pelo link.`
            : 'Cadastro rápido na recepção: só nome e WhatsApp. O cliente pode completar o perfil depois.'
        }
      >
        <SegmentedControl
          role="radiogroup"
          aria-label="Forma de cadastro"
          value={effectiveMode}
          onValueChange={(v) => {
            if (v === 'invite' || v === 'walk-in') setMode(v)
          }}
        >
          <SegmentedControlItem value="invite">Enviar convite</SegmentedControlItem>
          <SegmentedControlItem value="walk-in">Cadastrar agora</SegmentedControlItem>
        </SegmentedControl>
        {effectiveMode === 'walk-in' ? <WalkInCustomerForm onDone={() => setOpen(false)} /> : null}
        {effectiveMode === 'invite' && canInvite ? (
          <ClientInviteForm
            unitSlug={activeUnit.slug}
            baseUrl={resolveBaseUrlClient()}
            orgSlug={org.slug}
            orgName={org.name}
            actorId={user.uid}
          />
        ) : null}
        {effectiveMode === 'invite' && !canInvite ? (
          <p className="text-muted-foreground text-ui rounded-md border border-dashed p-4">
            A unidade {activeUnit?.name ?? 'ativa'} ainda não está com agendamento público ativo,
            então o convite por link não está disponível. Use &quot;Cadastrar agora&quot; ou
            publique o agendamento da unidade.
          </p>
        ) : null}
      </SheetDialogContent>
    </Dialog>
  )
}
