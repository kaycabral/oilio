import type { FiscalDocument } from '@/domain'
import { formatDeadline } from '@/features/fiscal/core/nfce-contingency'

const DEFAULT_CANCEL_MINUTES = 24 * 60

const CANCEL_MINUTES_BY_STATE: Readonly<Record<string, number>> = {
  AM: 30,
}

export const SALE_CANCEL_REASON = 'Venda cancelada pelo estabelecimento'

export function nfceCancelMinutes(state: string | null): number {
  return CANCEL_MINUTES_BY_STATE[state?.toUpperCase() ?? ''] ?? DEFAULT_CANCEL_MINUTES
}

export function nfceCancelDeadline(authorizedAt: string, state: string | null): Date {
  return new Date(new Date(authorizedAt).getTime() + nfceCancelMinutes(state) * 60 * 1000)
}

export type SaleCancelPlan =
  | { readonly kind: 'sale_only' }
  | { readonly kind: 'with_nfce'; readonly documentId: string }
  | { readonly kind: 'blocked'; readonly message: string }

export function saleCancelPlan(
  documents: readonly Pick<FiscalDocument, 'id' | 'status' | 'authorizedAt'>[],
  state: string | null,
  timeZone: string,
  now: Date = new Date(),
): SaleCancelPlan {
  if (documents.some((d) => d.status === 'contingency' || d.status === 'pending')) {
    return {
      kind: 'blocked',
      message:
        'A nota desta venda ainda não foi confirmada pela SEFAZ. Transmita a nota e tente cancelar de novo.',
    }
  }
  const authorized = documents.find((d) => d.status === 'authorized')
  if (!authorized) return { kind: 'sale_only' }
  if (!authorized.authorizedAt) return { kind: 'with_nfce', documentId: authorized.id }
  const deadline = nfceCancelDeadline(authorized.authorizedAt, state)
  if (deadline.getTime() <= now.getTime()) {
    return {
      kind: 'blocked',
      message: `O prazo para cancelar a nota desta venda acabou em ${formatDeadline(deadline, timeZone)}. A SEFAZ não aceita mais o cancelamento: fale com o contador para fazer a devolução ou o cancelamento extemporâneo.`,
    }
  }
  return { kind: 'with_nfce', documentId: authorized.id }
}
