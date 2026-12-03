'use client'

import { deleteMyDataAction } from '@/features/settings/adapters/privacy.actions'
import { signOutClient } from '@/shared/auth/sign-out'
import { Button, Input, SettingsItem } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

const CONFIRM_WORD = 'EXCLUIR'

export function DeleteMyDataForm() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [confirmText, setConfirmText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const canSubmit = confirmText.trim().toUpperCase() === CONFIRM_WORD

  function onSubmit() {
    if (pending) return
    setError(null)
    startTransition(async () => {
      const res = await deleteMyDataAction()
      if (!res.ok) {
        setError(res.error)
        return
      }
      await signOutClient()
      toast.success(
        res.cancelledActiveSubscription
          ? 'Seus dados foram anonimizados e sua assinatura ativa foi cancelada.'
          : 'Seus dados foram anonimizados.',
      )
      router.replace('/login')
      router.refresh()
    })
  }

  return (
    <form action={onSubmit}>
      <SettingsItem
        label="Anonimizar meus dados"
        description={
          <>
            Nome, WhatsApp, e-mail e data de nascimento são{' '}
            <strong>anonimizados de forma irreversível</strong> em todos os estabelecimentos. O
            histórico (vendas, comissões, agendamentos) é mantido por obrigação legal, com um rótulo
            neutro.
          </>
        }
      />
      <SettingsItem
        htmlFor="delete-confirm"
        label={
          <>
            Digite <strong>{CONFIRM_WORD}</strong> para confirmar
          </>
        }
      >
        <Input
          id="delete-confirm"
          name="confirm"
          autoComplete="off"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
        />
        <Button
          type="submit"
          variant="destructive"
          size="sm"
          disabled={!canSubmit}
          pending={pending}
          pendingLabel="Anonimizando…"
        >
          Excluir meus dados
        </Button>
      </SettingsItem>
      {error ? <p className="text-destructive text-ui">{error}</p> : null}
    </form>
  )
}
