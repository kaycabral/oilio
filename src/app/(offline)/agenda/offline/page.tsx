import { OfflineAgendaView } from '@/features/agenda/ui/OfflineAgendaView'
import { Main } from '@cbrl/design'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Agenda salva · Oilio',
  robots: { index: false, follow: false },
}

export default function OfflineAgendaPage() {
  return (
    <Main width="default">
      <OfflineAgendaView />
    </Main>
  )
}
