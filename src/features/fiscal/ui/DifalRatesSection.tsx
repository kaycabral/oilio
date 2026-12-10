'use client'

import type { DifalRate } from '@/domain'
import { saveDifalRate } from '@/features/fiscal/adapters/nfe.actions'
import { useNfeAction } from '@/features/fiscal/ui/use-nfe-action'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FieldError,
  Input,
} from '@cbrl/design'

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
    <Card>
      <CardHeader>
        <CardTitle className="text-body">Alíquotas do DIFAL por estado</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <p className="text-caption text-muted-foreground">
          Usadas na venda para consumidor final de outro estado. Os valores padrão são a alíquota
          modal de cada estado; confira com a contabilidade e ajuste se preciso. Um produto pode ter
          alíquota própria no cadastro.
        </p>
        {rates.map((rate) => (
          <DifalRateRow key={rate.state} rate={rate} canManage={canManage} />
        ))}
      </CardContent>
    </Card>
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
