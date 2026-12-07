'use client'

import type { BillingPhase } from '@/domain/billing/standing'
import { payNow } from '@/features/billing/adapters/checkout.actions'
import { PAYMENT_RETURN_PARAM } from '@/features/billing/core/payment-return'
import {
  Banner,
  BannerDescription,
  BannerTitle,
  Button,
  Dialog,
  SheetDialogContent,
  useIsMobile,
} from '@cbrl/design'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

type DuePhase = Exclude<BillingPhase, 'ok'>

export type PaymentDueBannerProps = {
  orgId: string
  unitId: string
  phase: DuePhase
  restrictsAt: string
  daysLeft: number
  canPay: boolean
}

const REFRESH_MS = 4000
const REFRESH_LIMIT_MS = 2 * 60 * 1000

function shortDate(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(iso))
}

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

function daysLeftLabel(daysLeft: number): string {
  return daysLeft === 1 ? 'Falta 1 dia' : `Faltam ${daysLeft} dias`
}

function compactCopy(phase: DuePhase, date: string, daysLeft: number, canPay: boolean) {
  const ask = 'Avise o responsável.'
  switch (phase) {
    case 'notice':
      return {
        tone: 'warning' as const,
        title: 'Plano Pro pendente',
        text: canPay ? `Regularize até ${date}.` : ask,
      }
    case 'warning':
      return {
        tone: 'destructive' as const,
        title: `Pro pausa em ${date}`,
        text: canPay ? `${daysLeftLabel(daysLeft)}.` : ask,
      }
    case 'restricted':
      return {
        tone: 'destructive' as const,
        title: 'Recursos Pro pausados',
        text: canPay ? 'Pague para reativar.' : ask,
      }
  }
}

function copy(phase: DuePhase, date: string, daysLeft: number, canPay: boolean) {
  const ask = 'Avise o responsável pela conta.'
  switch (phase) {
    case 'notice':
      return {
        tone: 'warning' as const,
        title: 'Pagamento do plano Pro pendente.',
        text: canPay ? `Regularize até ${date} para manter os recursos do Pro.` : ask,
      }
    case 'warning':
      return {
        tone: 'destructive' as const,
        title: `Os recursos do Pro serão pausados em ${date}.`,
        text: canPay
          ? `${daysLeftLabel(daysLeft)}. Pague agora para não perder comissões, relatórios e o restante do Pro.`
          : ask,
      }
    case 'restricted':
      return {
        tone: 'destructive' as const,
        title: 'Recursos do Pro pausados.',
        text: canPay ? 'Pague agora para reativar comissões, relatórios e o restante do Pro.' : ask,
      }
  }
}

/** @remarks
 * Shown while a payment is due. Back from Stripe (`?pagamento=1`) it turns into
 * "confirmando" and refreshes until the webhook clears the debt: then the
 * layout stops rendering it, and its disappearing is the confirmation.
 */
export function PaymentDueBanner({
  orgId,
  unitId,
  phase,
  restrictsAt,
  daysLeft,
  canPay,
}: PaymentDueBannerProps) {
  const router = useRouter()
  const compact = useIsMobile()
  const confirming = useSearchParams().get(PAYMENT_RETURN_PARAM) !== null
  const [pending, startPay] = useTransition()
  const [dialogOpen, setDialogOpen] = useDailyDialog(
    `oilio:payment-due-dialog:${orgId}:${unitId}`,
    canPay && phase === 'warning' && !confirming,
  )

  useEffect(() => {
    if (!confirming) return
    const started = Date.now()
    const timer = setInterval(() => {
      if (Date.now() - started > REFRESH_LIMIT_MS) clearInterval(timer)
      else router.refresh()
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [confirming, router])

  function pay() {
    startPay(async () => {
      const res = await payNow()
      if (!res.ok) toast.error(res.error)
    })
  }

  if (confirming) {
    return (
      <Banner tone="neutral" bar>
        <BannerTitle>Confirmando seu pagamento…</BannerTitle>
        <BannerDescription>
          {compact
            ? 'Leva alguns segundos.'
            : 'Pix costuma levar alguns segundos. Pode continuar usando.'}
        </BannerDescription>
      </Banner>
    )
  }

  const date = shortDate(restrictsAt)
  const c = (compact ? compactCopy : copy)(phase, date, daysLeft, canPay)
  const payLabel = compact ? 'Pagar' : 'Pagar agora'
  const payButton = (
    <Button size="sm" onClick={pay} disabled={pending}>
      {pending ? 'Abrindo…' : payLabel}
    </Button>
  )

  return (
    <>
      <Banner tone={c.tone} bar action={canPay ? payButton : undefined}>
        <BannerTitle>{c.title}</BannerTitle>
        <BannerDescription>{c.text}</BannerDescription>
      </Banner>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <SheetDialogContent
          title={`Seu plano Pro será pausado em ${daysLeft === 1 ? '1 dia' : `${daysLeft} dias`}`}
        >
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground pb-2">
              Em {date} você perde comissões, relatórios, equipe ilimitada e os demais recursos do
              Pro.
            </p>
            <Button size="lg" onClick={pay} disabled={pending}>
              {pending ? 'Abrindo…' : 'Pagar agora'}
            </Button>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Lembrar amanhã
            </Button>
          </div>
        </SheetDialogContent>
      </Dialog>
    </>
  )
}

/** @remarks Storage can be missing (private mode): then the dialog just shows again next visit. */
function snoozedDay(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function snooze(key: string): void {
  try {
    localStorage.setItem(key, today())
  } catch {
    return
  }
}

/** @remarks Opens at most once a day per org; closing it snoozes it until tomorrow. */
function useDailyDialog(key: string, eligible: boolean): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (eligible && snoozedDay(key) !== today()) setOpen(true)
  }, [eligible, key])

  function change(next: boolean) {
    setOpen(next)
    if (!next) snooze(key)
  }

  return [open, change]
}
