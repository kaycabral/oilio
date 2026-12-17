'use client'

import type { DifalRate } from '@/domain'
import { saveDifalRate } from '@/features/fiscal/adapters/nfe.actions'
import { useNfeAction } from '@/features/fiscal/ui/use-nfe-action'
import { Badge, Button, FieldError, FieldInfo, Input, SettingsGroup } from '@cbrl/design'

function formatRate(rate: number): string {
  return rate.toLocaleString('pt-BR', { maximumFractionDigits: 4 })
}

export function DifalRatesSection({
  rates,
  canManage,
}: {
  rates: DifalRate[]
  canManage: boolean
}) {
  return (
    <SettingsGroup
      title={
        <span className="inline-flex items-center gap-1">
          Alíquotas do DIFAL por estado
          <FieldInfo label="Sobre as alíquotas do DIFAL">
            Usadas na venda para consumidor final de outro estado. Os valores padrão são a alíquota
            modal de cada estado; confira com a contabilidade e ajuste se preciso. Um produto pode
            ter alíquota própria no cadastro.
          </FieldInfo>
        </span>
      }
    >
      <div className="flex flex-col gap-2 p-4">
        <div className="text-caption text-muted-foreground flex gap-2" aria-hidden>
          <span className="w-8">UF</span>
          <span className="w-24">Interna (%)</span>
          <span className="w-24">FCP (%)</span>
        </div>
        {rates.map((rate) => (
          <DifalRateRow key={rate.state} rate={rate} canManage={canManage} />
        ))}
      </div>
    </SettingsGroup>
  )
}

function DifalRateRow({ rate, canManage }: { rate: DifalRate; canManage: boolean }) {
  const { pending, error, run } = useNfeAction(saveDifalRate)

  return (
    <form
      action={(formData) => run(formData)}
      className="flex flex-wrap items-center gap-2 border-t pt-2 first-of-type:border-t-0"
    >
      <input type="hidden" name="state" value={rate.state} />
      <span className="text-ui w-8 font-medium">{rate.state}</span>
      <fieldset disabled={!canManage || pending} className="contents">
        <Input
          autoComplete="off"
          name="internalRate"
          aria-label={`Alíquota interna de ${rate.state} (%)`}
          inputMode="decimal"
          className="w-24"
          defaultValue={formatRate(rate.internalRate)}
        />
        <Input
          autoComplete="off"
          name="fcpRate"
          aria-label={`Fundo de pobreza de ${rate.state} (%)`}
          inputMode="decimal"
          className="w-24"
          defaultValue={formatRate(rate.fcpRate)}
        />
        {canManage ? (
          <Button type="submit" variant="outline" pending={pending} pendingLabel="Salvando…">
            Salvar
          </Button>
        ) : null}
        {rate.custom && canManage ? (
          <Button type="submit" variant="ghost" name="reset" value="on">
            Voltar ao padrão
          </Button>
        ) : null}
      </fieldset>
      {rate.custom ? <Badge variant="secondary">Ajustada</Badge> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </form>
  )
}
