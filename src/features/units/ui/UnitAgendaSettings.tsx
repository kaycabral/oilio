import { appointmentAgenda, type Unit } from '@/domain'
import { Badge, Card, CardContent, CardHeader, CardTitle, Typography } from '@cbrl/design'

export function UnitAgendaSettings({ unit }: { unit: Unit }) {
  const appointment = appointmentAgenda(unit.agenda)
  if (!appointment) return null

  const { cancellationPolicy, confirmationTemplates } = appointment

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-body">Agenda · políticas e mensagens</CardTitle>
        <Badge variant="secondary">Por agendamento</Badge>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-2">
          <Typography variant="section">Política de cancelamento</Typography>
          {cancellationPolicy.enabled ? (
            <p className="text-muted-foreground text-ui">
              Cancelamento pelo cliente permitido com antecedência mínima de{' '}
              {cancellationPolicy.minNoticeMinutes} minutos.
            </p>
          ) : (
            <p className="text-muted-foreground text-ui">Cancelamento pelo cliente desativado.</p>
          )}
        </section>

        <section className="space-y-2">
          <Typography variant="section">Mensagens automáticas</Typography>
          <dl className="text-ui grid grid-cols-1 gap-2 sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">Confirmação</dt>
            <dd className="whitespace-pre-wrap">{confirmationTemplates.confirmation || '—'}</dd>
            <dt className="text-muted-foreground">Lembrete</dt>
            <dd className="whitespace-pre-wrap">{confirmationTemplates.reminder || '—'}</dd>
            <dt className="text-muted-foreground">Cancelamento</dt>
            <dd className="whitespace-pre-wrap">{confirmationTemplates.cancellation || '—'}</dd>
          </dl>
        </section>
      </CardContent>
    </Card>
  )
}
