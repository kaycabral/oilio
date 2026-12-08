'use client'

import { AddressFields } from '@/components/address-fields'
import { PhoneInput } from '@/components/PhoneInput'
import { EMPTY_ADDRESS, isUnitPubliclyLive, type Customer } from '@/domain'
import {
  issueCustomerInvite,
  registerWalkInCustomer,
  updateCustomer,
  updateCustomerProfile,
} from '@/features/customers/adapters/customers.actions'
import { birthDateToIso, isoToBirthDate, maskBirthDate } from '@/features/customers/core/birth-date'
import { formatCustomerCpf, type CustomerProfile } from '@/features/customers/core/customer-profile'
import { buildClientInviteWhatsapp } from '@/shared/invite/client-invite'
import { useOrg } from '@/shared/org/org-context'
import { resolveBaseUrlClient } from '@/shared/site-url-client'
import { formatBrazilPhone, normalizeBrazilMobile } from '@cbrl/br/phone'
import {
  Button,
  CreateDialog,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  WhatsappIcon,
} from '@cbrl/design'
import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

export function CustomerDialog({
  open,
  onOpenChange,
  customer,
  profile,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  customer?: Customer
  profile?: CustomerProfile
}) {
  const isEdit = customer !== undefined
  const [name, setName] = useState(customer?.name ?? '')
  const [mobile, setMobile] = useState(customer?.mobile ? formatBrazilPhone(customer.mobile) : '')
  const [birthText, setBirthText] = useState(isoToBirthDate(customer?.birthDate))
  const birthDate = birthDateToIso(birthText) ?? ''
  const [error, setError] = useState<string | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [pending, startTransition] = useTransition()
  const nameId = useId()
  const mobileId = useId()
  const birthId = useId()
  const emailId = useId()
  const taxId = useId()

  const { org, user, units, activeUnitId } = useOrg()
  const activeUnit = units.find((u) => u.id === activeUnitId) ?? null
  const canInvite = activeUnit !== null && isUnitPubliclyLive(activeUnit)

  const mobileValid = normalizeBrazilMobile(mobile) !== null
  const canSubmit = name.trim().length >= 2 && mobileValid

  function reset(): void {
    setName(customer?.name ?? '')
    setMobile(customer?.mobile ? formatBrazilPhone(customer.mobile) : '')
    setBirthText(isoToBirthDate(customer?.birthDate))
    setError(null)
    setFormKey((k) => k + 1)
  }

  function handleOpenChange(next: boolean): void {
    if (!next) reset()
    onOpenChange(next)
  }

  function onSubmit(data: FormData): void {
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
      const text = (key: string) => {
        const value = data.get(key)
        return typeof value === 'string' ? value.trim() : ''
      }
      const profileInput = {
        email: text('email'),
        taxId: text('taxId'),
        address: {
          postalCode: text('postalCode'),
          state: text('state'),
          city: text('city'),
          neighborhood: text('neighborhood'),
          street: text('street'),
          number: text('number'),
          complement: text('complement'),
        },
      }
      const hasProfile =
        profileInput.email !== '' ||
        profileInput.taxId !== '' ||
        Object.values(profileInput.address).some((v) => v !== '')
      if (isEdit ? profile !== undefined : hasProfile) {
        const customerId =
          'customerId' in res && typeof res.customerId === 'string'
            ? res.customerId
            : (customer?.id ?? '')
        const saved = await updateCustomerProfile(customerId, profileInput)
        if (!saved.ok) {
          if (isEdit) {
            setError(saved.error)
            return
          }
          toast.warning(`Cliente cadastrado, mas os dados extras não foram salvos: ${saved.error}`)
          handleOpenChange(false)
          return
        }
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={mobileId} required>
            WhatsApp
          </FieldLabel>
          <PhoneInput
            key={formKey}
            id={mobileId}
            name="whatsapp"
            autoComplete="off"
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
          <FieldLabel htmlFor={birthId}>Nascimento</FieldLabel>
          <Input
            id={birthId}
            autoComplete="off"
            inputMode="numeric"
            placeholder="DD/MM/AA"
            maxLength={8}
            value={birthText}
            onChange={(e) => setBirthText(maskBirthDate(e.target.value))}
          />
        </Field>
      </div>

      <>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={taxId}>CPF</FieldLabel>
            <Input
              id={taxId}
              name="taxId"
              autoComplete="off"
              inputMode="numeric"
              placeholder="000.000.000-00"
              maxLength={14}
              defaultValue={profile ? (formatCustomerCpf(profile.taxId) ?? '') : ''}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={emailId}>E-mail</FieldLabel>
            <Input
              id={emailId}
              name="email"
              type="email"
              autoComplete="off"
              inputMode="email"
              placeholder="nome@email.com"
              defaultValue={profile?.email ?? ''}
            />
          </Field>
        </div>
        <AddressFields defaults={profile?.address ?? EMPTY_ADDRESS} optional compact />
      </>

      {error ? <FieldError>{error}</FieldError> : null}
    </CreateDialog>
  )
}
