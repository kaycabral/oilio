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
  Typography,
} from '@cbrl/design'
import { Store } from 'lucide-react'
import { FinanceHeader } from './FixedCostForm'
import { FixedCostList } from './FixedCostList'

export function FinanceView(props: FinancePageProps) {
  return (
    <>
      <FinanceHeader unitId={props.hasActiveUnit ? props.unitId : null} />

      {props.hasActiveUnit ? (
        <>
          <BreakEvenCard breakEven={props.breakEven} />
          <FixedCostList fixedCosts={props.fixedCosts} />
        </>
      ) : (
        <EmptyState
          icon={<Store />}
          title="Nenhuma unidade ativa"
          description="Cadastre uma unidade para começar a registrar custos fixos."
        />
      )}
    </>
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
