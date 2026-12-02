import { PARTIAL_LABEL_TEXT, type GoalTracking } from '@/features/copilot/core/tracking'
import { formatBRLFromCents } from '@cbrl/br/money'

function formatPct(pct: number): string {
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

const TARGET_LABEL = 'Meta de lucro do mês'
const REALIZED_LABEL = 'Realizado'
const PARTIAL_LABEL = 'Parcialidade do realizado'
const PROJECTION_LABEL = 'Projeção de fechamento (nesse ritmo)'
const MRR_LABEL = 'MRR (observação — fora do realizado)'

export function GoalTrackingPanel({
  tracking,
  mrrCents,
}: {
  tracking: GoalTracking
  mrrCents: number
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div role="group" aria-label={TARGET_LABEL}>
          <p className="text-muted-foreground text-ui">{TARGET_LABEL}</p>
          <p className="text-2xl font-semibold">{formatBRLFromCents(tracking.targetCents)}</p>
        </div>
        <div className="space-y-1">
          <div role="group" aria-label={REALIZED_LABEL}>
            <p className="text-muted-foreground text-ui">
              {REALIZED_LABEL} ({formatPct(tracking.pacePct)})
            </p>
            <p className="text-2xl font-semibold">{formatBRLFromCents(tracking.realizedCents)}</p>
          </div>
          <div role="group" aria-label={PARTIAL_LABEL}>
            <p className="text-muted-foreground text-xs">
              {PARTIAL_LABEL_TEXT[tracking.partialLabel]}
            </p>
          </div>
        </div>
      </div>

      <div className="border-t pt-3" role="group" aria-label={PROJECTION_LABEL}>
        <p className="text-muted-foreground text-ui">{PROJECTION_LABEL}</p>
        {tracking.projectionCents === null ? (
          <p className="text-title font-medium">n/d — sem vendas ainda</p>
        ) : (
          <p className="text-title font-medium">
            {formatBRLFromCents(tracking.projectionCents)}
            {tracking.projectionPct !== null ? (
              <span className="text-muted-foreground text-ui">
                {' '}
                ({formatPct(tracking.projectionPct)} da meta)
              </span>
            ) : null}
          </p>
        )}
      </div>

      {mrrCents > 0 ? (
        <div className="border-t pt-3" role="group" aria-label={MRR_LABEL}>
          <p className="text-muted-foreground text-ui">{MRR_LABEL}</p>
          <p className="text-title font-medium">
            {formatBRLFromCents(mrrCents)}
            <span className="text-muted-foreground text-ui"> /mês recorrente</span>
          </p>
        </div>
      ) : null}
    </div>
  )
}
