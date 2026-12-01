import { loadMyAppointmentsPage } from '@/features/me/adapters/load-me'
import { MyAppointmentsList } from '@/features/me/ui/MyAppointmentsList'
import { Main, PageHeader } from '@cbrl/design'
import type { Metadata } from 'next'
import { connection } from 'next/server'

export const metadata: Metadata = { title: 'Meus agendamentos' }

export default async function MyAppointmentsPage() {
  await connection()
  const { upcoming, past } = await loadMyAppointmentsPage()

  return (
    <Main width="narrow">
      <PageHeader
        title="Meus agendamentos"
        description="Próximos e histórico em todos os estabelecimentos onde você agendou."
      />
      <MyAppointmentsList
        label="Próximos agendamentos"
        heading="Próximos"
        rows={upcoming}
        empty={{
          title: 'Nenhum agendamento futuro',
          description: 'Encontre um estabelecimento e agende.',
        }}
      />
      {past.length > 0 ? (
        <MyAppointmentsList label="Histórico de agendamentos" heading="Histórico" rows={past} />
      ) : null}
    </Main>
  )
}
