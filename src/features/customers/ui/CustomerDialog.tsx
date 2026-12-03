'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { isUnitPubliclyLive, type Customer } from '@/domain'
import {
  issueCustomerInvite,
  registerWalkInCustomer,
  updateCustomer,
} from '@/features/customers/adapters/customers.actions'
import { buildClientInviteWhatsapp } from '@/shared/invite/client-invite'
import { useOrg } from '@/shared/org/org-context'
import { resolveBaseUrlClient } from '@/shared/site-url-client'
import { formatBrazilPhone, normalizeBrazilMobile } from '@cbrl/br/phone'
import {
  Button,
  CreateDialog,
  DateField,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  WhatsappIcon,
} from '@cbrl/design'
import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

function todayIso(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function CustomerDialog({
  open,
  onOpenChange,
  customer,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  customer?: Customer
}) {
  const isEdit = customer !== undefined
  const [name, setName] = useState(customer?.name ?? '')
  const [mobile, setMobile] = useState(customer?.mobile ? formatBrazilPhone(customer.mobile) : '')
  const [birthDate, setBirthDate] = useState(customer?.birthDate ?? '')
  const [error, setError] = useState<string | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [pending, startTransition] = useTransition()
  const nameId = useId()
  const mobileId = useId()
  const birthId = useId()

  const { org, user, units, activeUnitId } = useOrg()
  const activeUnit = units.find((u) => u.id === activeUnitId) ?? null
  const canInvite = activeUnit !== null && isUnitPubliclyLive(activeUnit)

  const mobileValid = normalizeBrazilMobile(mobile) !== null
  const canSubmit = name.trim().length >= 2 && mobileValid

  function reset(): void {
    setName(customer?.name ?? '')
    setMobile(customer?.mobile ? formatBrazilPhone(customer.mobile) : '')
    setBirthDate(customer?.birthDate ?? '')
    setError(null)
    setFormKey((k) => k + 1)
  }

  function handleOpenChange(next: boolean): void {
    if (!next) reset()
    onOpenChange(next)
  }

  function onSubmit(): void {
    setError(null)
    startTransition(async () => {
      const input = { name, mobile, birthDate }
      const res = isEdit
        ? await updateCustomer(customer.id, input)
        : await registerWalkInCustomer(input)
      if (!res.ok) {
        setError(res.error)
        return
      }
      toast.success(isEdit ? 'Cliente atualizado' : 'Cliente cadastrado')
      handleOpenChange(false)
    })
  }

  function onInvite(): void {
    if (!activeUnit || !mobileValid) return
    setError(null)
    const tab = window.open('', '_blank')
    startTransition(async () => {
      const res = await issueCustomerInvite({
        unitSlug: activeUnit.slug,
        customer: { name, mobile, birthDate },
      })
      const link = res.ok
        ? buildClientInviteWhatsapp({
            rawPhone: mobile,
            baseUrl: resolveBaseUrlClient(),
            orgName: org.name,
            invite: {
              orgSlug: org.slug,
              unitSlug: activeUnit.slug,
              intent: 'signup',
              attribution: {
                source: 'whatsapp',
                medium: 'invite',
                campaign: null,
                content: null,
                term: null,
                actorId: user.uid,
                intent: 'signup',
              },
              claim: res.claim ?? undefined,
            },
          })
        : res
      if (!link.ok) {
        tab?.close()
        setError(link.error)
        return
      }
      if (tab) {
        tab.opener = null
        tab.location.href = link.href
      } else {
        window.location.href = link.href
      }
      toast.success('Convite aberto no WhatsApp')
      handleOpenChange(false)
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={isEdit ? 'Editar cliente' : 'Novo cliente'}
      onSubmit={onSubmit}
      canSubmit={canSubmit}
      pending={pending}
      submitLabel={isEdit ? 'Salvar' : 'Criar'}
    >
      <Field>
        <FieldLabel htmlFor={nameId} required>
          Nome
        </FieldLabel>
        <Input
          id={nameId}
          name="name"
          autoComplete="off"
          placeholder="Nome do cliente"
          required
          minLength={2}
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={mobileId} required>
          WhatsApp
        </FieldLabel>
        <PhoneInput
          key={formKey}
          id={mobileId}
          name="whatsapp"
          required
          defaultValue={mobile}
          onValueChange={setMobile}
        />
        {isEdit ? null : (
          <FieldDescription className="flex flex-wrap items-center gap-x-1">
            {canInvite ? (
              <>
                Prefere que o cliente preencha?
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  disabled={!mobileValid || pending}
                  onClick={onInvite}
                >
                  <WhatsappIcon className="size-3.5" />
                  Enviar convite pelo WhatsApp
                </Button>
              </>
            ) : (
              'Convite por link indisponível: ative o agendamento público desta unidade.'
            )}
          </FieldDescription>
        )}
      </Field>

      <Field>
        <FieldLabel htmlFor={birthId}>Data de nascimento</FieldLabel>
        <DateField
          id={birthId}
          name="birthDate"
          value={birthDate}
          onValueChange={setBirthDate}
          captionLayout="dropdown"
          max={todayIso()}
        />
      </Field>

      {error ? <FieldError>{error}</FieldError> : null}
    </CreateDialog>
  )
}
