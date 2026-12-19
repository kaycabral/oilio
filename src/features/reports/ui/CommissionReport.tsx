'use client'

import {
  liquidationStatusOf,
  type Commission,
  type CommissionReportSummary,
  type CoveredAttendanceSummary,
  type LiquidationStatus,
  type MemberCommissionSummary,
} from '@/domain'
import {
  markCommissionsPaidFormAction,
  type MarkPaidFormState,
} from '@/features/reports/adapters/reports.actions'
import { formString } from '@/shared/form-data'
import { toRoute } from '@/shared/routes'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Badge,
  Button,
  EmptyState,
  FilterMenu,
  Input,
  Label,
  List,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Typography,
} from '@cbrl/design'
import { CreditCard, HandCoins, Percent } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useActionState, useId, useTransition } from 'react'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR')
}

const STATUS_LABEL: Record<LiquidationStatus, string> = {
  pendente: 'Pendente',
  pago: 'Pago',
}

const STATUS_TONE: Record<LiquidationStatus, 'warning' | 'success'> = {
  pendente: 'warning',
  pago: 'success',
}

const STATUS_ORDER: LiquidationStatus[] = ['pendente', 'pago']

const ALL = 'all'

function CommissionsEmpty({ isFiltered, onClear }: { isFiltered: boolean; onClear: () => void }) {
  if (!isFiltered) return <EmptyState icon={<Percent />} title="Nenhuma comissão no período" />
  return (
    <EmptyState
      icon={<Percent />}
      title="Nenhuma comissão corresponde a esses filtros"
      action={{ label: 'Limpar filtros', onClick: onClear }}
    />
  )
}

export function CommissionReport({
  commissions,
  summary,
  byMember,
  coveredByMember,
  members,
  memberNameByUserId,
  fromDate,
  toDate,
  fromIso,
  toIso,
  memberFilter,
  statusFilter,
  canMarkPaid,
}: {
  commissions: Commission[]
  summary: CommissionReportSummary
  byMember: MemberCommissionSummary[]
  coveredByMember: CoveredAttendanceSummary[]
  members: { userId: string; name: string }[]
  memberNameByUserId: Record<string, string>
  fromDate: string
  toDate: string
  fromIso: string
  toIso: string
  memberFilter: string | null
  statusFilter: LiquidationStatus | null
  canMarkPaid: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const fromId = useId()
  const toId = useId()
  const paymentProofId = useId()
  const [markState, markAction, marking] = useActionState<MarkPaidFormState, FormData>(
    markCommissionsPaidFormAction,
    { ok: false },
  )

  const pendingCount = commissions.filter((c) => liquidationStatusOf(c) === 'pendente').length
  const canBatchPay = canMarkPaid && memberFilter !== null && pendingCount > 0

  function pushParams(updates: Record<string, string>) {
    const next = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== ALL) next.set(key, value)
      else next.delete(key)
    }
    startTransition(() => {
      router.push(toRoute(`${pathname}?${next.toString()}`))
    })
  }

  function applyFilters(formData: FormData) {
    pushParams({
      from: formString(formData, 'from').trim(),
      to: formString(formData, 'to').trim(),
    })
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <Typography variant="title">Relatório de comissões</Typography>
        <p className="text-muted-foreground text-ui">
          Comissões do período, por membro e status de liquidação.
        </p>
      </header>

      <form action={applyFilters} className="flex flex-wrap items-end gap-3">
        <div className="text-ui flex flex-col gap-2">
          <Label htmlFor={fromId}>De</Label>
          <Input
            autoComplete="off"
            id={fromId}
            type="date"
            name="from"
            defaultValue={fromDate}
            aria-label="De"
            className="w-40"
          />
        </div>
        <div className="text-ui flex flex-col gap-2">
          <Label htmlFor={toId}>Até</Label>
          <Input
            autoComplete="off"
            id={toId}
            type="date"
            name="to"
            defaultValue={toDate}
            aria-label="Até"
            className="w-40"
          />
        </div>
        <Button type="submit" pending={pending} pendingLabel="Filtrando…">
          Filtrar
        </Button>
        <FilterMenu
          activeCount={(memberFilter ? 1 : 0) + (statusFilter ? 1 : 0)}
          onClear={() => pushParams({ member: '', status: '' })}
          filters={[
            {
              key: 'member',
              label: 'Membro',
              value: memberFilter ?? '',
              onChange: (member: string) => pushParams({ member }),
              options: [
                { value: '', label: 'Todos' },
                ...members.map((m) => ({ value: m.userId, label: m.name })),
              ],
            },
            {
              key: 'status',
              label: 'Status',
              value: statusFilter ?? '',
              onChange: (status: string) => pushParams({ status }),
              options: [
                { value: '', label: 'Todos' },
                ...STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
              ],
            },
          ]}
        />
      </form>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {STATUS_ORDER.filter((s) => summary.byStatus[s].count > 0).map((s) => (
          <div key={s} className="border-border rounded-md border p-3">
            <div className="text-muted-foreground text-xs">{STATUS_LABEL[s]}</div>
            <div className="font-medium tabular-nums">
              {formatBRLFromCents(summary.byStatus[s].totalCents)}
            </div>
            <div className="text-muted-foreground text-xs">
              {summary.byStatus[s].count} comissão(ões)
            </div>
          </div>
        ))}
        <div className="bg-muted/40 rounded-md p-3">
          <div className="text-muted-foreground text-xs">Total</div>
          <div className="font-semibold tabular-nums">{formatBRLFromCents(summary.totalCents)}</div>
          <div className="text-muted-foreground text-xs">{summary.count} comissão(ões)</div>
        </div>
      </section>

      {byMember.length > 0 ? (
        <section className="space-y-2">
          <Typography variant="section" as="h2">
            Por membro
          </Typography>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Membro</TableHead>
                <TableHead className="text-right">Pendente</TableHead>
                <TableHead className="text-right">Pago</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {byMember.map((row) => (
                <TableRow key={row.attributedUserId}>
                  <TableCell className="font-medium">
                    {memberNameByUserId[row.attributedUserId] ?? '—'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBRLFromCents(row.byStatus.pendente.totalCents)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBRLFromCents(row.byStatus.pago.totalCents)}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatBRLFromCents(row.totalCents)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}

      <section className="space-y-2">
        <Typography variant="section" as="h2">
          Atendimentos cobertos por assinatura
        </Typography>
        <p className="text-muted-foreground text-xs">
          Serviços executados com cobertura de assinatura no período. Não geram comissão — base para
          o rateio do fundo da assinatura.
        </p>
        {coveredByMember.length === 0 ? (
          <EmptyState icon={<CreditCard />} title="Nenhum atendimento coberto no período" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Profissional</TableHead>
                <TableHead className="text-right">Atendimentos</TableHead>
                <TableHead className="text-right">Valor de catálogo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {coveredByMember.map((row) => (
                <TableRow key={row.memberOperationId}>
                  <TableCell className="font-medium">
                    {memberNameByUserId[row.memberOperationId] ?? '—'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBRLFromCents(row.catalogValueCents)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      {canBatchPay ? (
        <form action={markAction} className="border-border space-y-3 rounded-md border p-4">
          <input type="hidden" name="attributedUserId" value={memberFilter ?? ''} />
          <input type="hidden" name="fromIso" value={fromIso} />
          <input type="hidden" name="toIso" value={toIso} />
          <div className="space-y-1">
            <Typography variant="section" as="h2">
              Marcar comissões pendentes como pagas
            </Typography>
            <p className="text-muted-foreground text-xs">
              {pendingCount} comissão(ões) pendente(s) de{' '}
              {memberNameByUserId[memberFilter ?? ''] ?? 'este membro'} no período serão marcadas
              como pagas com a data de hoje.
            </p>
          </div>
          <div className="text-ui flex flex-col gap-2">
            <Label htmlFor={paymentProofId}>Comprovante (opcional)</Label>
            <Input
              autoComplete="off"
              id={paymentProofId}
              type="text"
              name="paymentProof"
              placeholder="Link do comprovante (ex.: print do Pix)"
              aria-label="Comprovante"
              className="max-w-md"
            />
          </div>
          <Button type="submit" disabled={marking}>
            {marking ? 'Marcando…' : 'Marcar pago'}
          </Button>
          {markState.ok && markState.markedCount ? (
            <p className="text-success text-ui" role="status">
              {markState.markedCount} comissão(ões) marcada(s) como paga(s).
            </p>
          ) : null}
          {markState.error ? (
            <p className="text-destructive text-ui" role="alert">
              {markState.error}
            </p>
          ) : null}
        </form>
      ) : null}

      <section>
        {commissions.length === 0 ? (
          <CommissionsEmpty
            isFiltered={Boolean(memberFilter || statusFilter)}
            onClear={() => pushParams({ member: '', status: '' })}
          />
        ) : (
          <List
            items={commissions}
            getKey={(c) => c.id}
            renderItem={(c) => {
              const status = liquidationStatusOf(c)
              return {
                icon: <HandCoins />,
                title: memberNameByUserId[c.attributedUserId] ?? '—',
                badge: <Badge variant={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>,
                description: `${c.itemName} · ${formatDate(c.createdAt)}`,
                trailing: formatBRLFromCents(c.amountCents),
              }
            }}
          />
        )}
      </section>
    </div>
  )
}
