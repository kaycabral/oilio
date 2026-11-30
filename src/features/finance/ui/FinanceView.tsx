import type { FinancePageProps } from '@/features/finance/adapters/load-finance'
import type { BreakEven } from '@/features/finance/core/cuts'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  Typography,
} from '@cbrl/design'
import { FixedCostForm } from './FixedCostForm'
import { FixedCostList } from './FixedCostList'

export function FinanceView(props: FinancePageProps) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Financeiro" description="Custos fixos e ponto de equilíbrio da unidade." />

      {props.hasActiveUnit ? (
        <>
          <BreakEvenCard breakEven={props.breakEven} />
          <div className="grid gap-6 md:grid-cols-2">
            <FixedCostList fixedCosts={props.fixedCosts} />
            <Card>
              <CardHeader>
                <CardTitle>Adicionar custo fixo</CardTitle>
                <CardDescription>Aluguel, salários, luz… vale por mês.</CardDescription>
              </CardHeader>
              <CardContent>
                <FixedCostForm unitId={props.unitId} />
              </CardContent>
            </Card>
          </div>
        </>
      ) : (
        <EmptyState
          title="Nenhuma unidade ativa"
          description="Cadastre uma unidade para começar a registrar custos fixos."
        />
      )}
    </div>
  )
}

function BreakEvenCard({ breakEven }: { breakEven: BreakEven }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ponto de equilíbrio</CardTitle>
        <CardDescription>Quanto vender no mês para se pagar.</CardDescription>
      </CardHeader>
      <CardContent>
        {breakEven.computable ? (
          <div className="flex flex-col gap-1">
            <Typography variant="large">
              Pra se pagar, venda {formatBRLFromCents(breakEven.breakEvenRevenueCents)}/mês
            </Typography>
            <Typography variant="muted">
              Custo fixo {formatBRLFromCents(breakEven.fixedCostCents)} ÷ margem{' '}
              {Math.round(breakEven.marginRatio * 100)}%
            </Typography>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <Typography variant="muted">
              Indisponível — cadastre e venda para calcular a margem.
            </Typography>
            <Typography variant="muted">
              Custo fixo cadastrado: {formatBRLFromCents(breakEven.fixedCostCents)}.
            </Typography>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
