'use client'

import { PhoneInput } from '@/components/PhoneInput'
import type { OrgRole } from '@/features/roles/core/org-role'
import { createInvite } from '@/features/team/adapters/team.actions'
import { useOrg } from '@/shared/org/org-context'
import { normalizeBrazilMobile } from '@cbrl/br/phone'
import {
  AppBarActions,
  AppBarButton,
  Button,
  CreateDialog,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
} from '@cbrl/design'
import { Link2, UserPlus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { RolePicker } from './RolePicker'

type Minted = { link: string; whatsappHref: string }

export function InviteDialog({ roles }: { roles: OrgRole[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [roleId, setRoleId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [pending, startTransition] = useTransition()
  const minted = useRef<Minted | null>(null)
  const nameId = useId()
  const mobileId = useId()

  const { units, activeUnitId } = useOrg()
  const unitName = units.find((u) => u.id === activeUnitId)?.name ?? null
  const canSubmit =
    name.trim().length >= 2 && normalizeBrazilMobile(mobile) !== null && roleId !== ''

  function invalidate(): void {
    minted.current = null
  }

  function reset(): void {
    setName('')
    setMobile('')
    setRoleId('')
    setError(null)
    setFormKey((k) => k + 1)
    invalidate()
  }

  function handleOpenChange(next: boolean): void {
    if (!next) reset()
    setOpen(next)
  }

  async function mint(): Promise<Minted | null> {
    if (minted.current) return minted.current
    const data = new FormData()
    data.set('name', name)
    data.set('mobile', mobile)
    data.set('roleId', roleId)
    const res = await createInvite(data)
    if (!res.ok) {
      setError(res.error)
      return null
    }
    minted.current = { link: res.inviteLink, whatsappHref: res.whatsappHref }
    return minted.current
  }

  function onSubmit(): void {
    setError(null)
    const popup = window.open('', '_blank')
    startTransition(async () => {
      const invite = await mint()
      if (!invite) {
        popup?.close()
        return
      }
      if (popup) {
        popup.opener = null
        popup.location.href = invite.whatsappHref
      }
      toast.success('Convite aberto no WhatsApp')
      handleOpenChange(false)
      router.refresh()
    })
  }

  function onCopy(): void {
    if (!canSubmit) return
    setError(null)
    startTransition(async () => {
      const invite = await mint()
      if (!invite) return
      await navigator.clipboard.writeText(invite.link)
      toast.success('Link do convite copiado')
      router.refresh()
    })
  }

  return (
    <>
      <Button variant="default" size="sm" className="max-md:hidden" onClick={() => setOpen(true)}>
        <UserPlus aria-hidden="true" />
        Convidar
      </Button>
      <AppBarActions>
        <AppBarButton aria-label="Convidar membro" onClick={() => setOpen(true)}>
          <UserPlus aria-hidden="true" />
        </AppBarButton>
      </AppBarActions>
      <CreateDialog
        open={open}
        onOpenChange={handleOpenChange}
        title="Convidar membro"
        description={
          unitName
            ? `Para a unidade ${unitName}. Outras unidades você libera depois, editando o membro.`
            : 'Outras unidades você libera depois, editando o membro.'
        }
        onSubmit={onSubmit}
        canSubmit={canSubmit}
        pending={pending}
        submitLabel="Enviar pelo WhatsApp"
      >
        <Field>
          <FieldLabel htmlFor={nameId} required>
            Nome
          </FieldLabel>
          <Input
            id={nameId}
            name="name"
            autoComplete="off"
            placeholder="Nome do convidado"
            required
            minLength={2}
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              invalidate()
            }}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor={mobileId} required>
            WhatsApp
          </FieldLabel>
          <PhoneInput
            key={formKey}
            id={mobileId}
            name="mobile"
            autoComplete="off"
            required
            onValueChange={(value) => {
              setMobile(value)
              invalidate()
            }}
          />
          <FieldDescription className="flex flex-wrap items-center gap-x-1">
            Prefere outro canal?
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0"
              disabled={!canSubmit || pending}
              onClick={onCopy}
            >
              <Link2 className="size-3.5" aria-hidden="true" />
              Copiar link do convite
            </Button>
          </FieldDescription>
        </Field>

        <RolePicker
          roles={roles}
          value={roleId}
          onValueChange={(next) => {
            setRoleId(next)
            invalidate()
          }}
        />

        {error ? <FieldError>{error}</FieldError> : null}
      </CreateDialog>
    </>
  )
}
