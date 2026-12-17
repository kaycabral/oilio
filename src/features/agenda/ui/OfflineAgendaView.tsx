'use client'

import { getTodayInOrgTz } from '@/domain'
import {
  offlineBannerText,
  offlineDayTitle,
  offlineStatusLabel,
  orgClock,
  parseOfflineAgenda,
  upcomingDays,
  type OfflineAgenda,
} from '@/features/agenda/core/offline-agenda'
import { readOfflineAgenda, subscribeOfflineAgenda } from '@/shared/offline/offline-agenda-storage'
import {
  Banner,
  BannerDescription,
  BannerTitle,
  EmptyState,
  GroupedList,
  GroupedListItem,
  PageHeader,
} from '@cbrl/design'
import { CalendarDays, CloudOff } from 'lucide-react'
import { useEffect, useMemo, useSyncExternalStore } from 'react'

function useStoredAgenda(): string | null {
  return useSyncExternalStore(subscribeOfflineAgenda, readOfflineAgenda, () => null)
}

function useReturnWhenOnline(): void {
  useEffect(() => {
    const back = () => window.location.reload()
    window.addEventListener('online', back)
    return () => window.removeEventListener('online', back)
  }, [])
}

function SavedAgenda({ agenda }: { agenda: OfflineAgenda }) {
  const now = useMemo(() => new Date(), [])
  const today = getTodayInOrgTz(agenda.timezone, now)
  const days = upcomingDays(agenda, now)
  return (
    <div className="flex flex-col gap-4">
      {days.map((day) => (
        <GroupedList key={day.date} title={offlineDayTitle(day.date, today)}>
          {day.entries.length === 0 ? (
            <GroupedListItem description="Nenhum agendamento salvo para este dia.">
              Dia livre
            </GroupedListItem>
          ) : (
            day.entries.map((entry) => (
              <GroupedListItem
                key={`${entry.startAt}-${entry.professional}-${entry.customer}`}
                description={`${entry.service} · ${entry.professional}`}
                value={offlineStatusLabel(entry.status)}
              >
                {`${orgClock(entry.startAt, agenda.timezone)}–${orgClock(entry.endAt, agenda.timezone)} · ${entry.customer}`}
              </GroupedListItem>
            ))
          )}
        </GroupedList>
      ))}
    </div>
  )
}

export function OfflineAgendaView() {
  const raw = useStoredAgenda()
  useReturnWhenOnline()
  const agenda = useMemo(() => (raw === null ? null : parseOfflineAgenda(raw, new Date())), [raw])

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Agenda" />
      <Banner tone="warning" icon={<CloudOff aria-hidden />} role="status">
        <BannerTitle>
          {agenda ? offlineBannerText(agenda) : 'Sem internet: nenhuma agenda salva neste aparelho'}
        </BannerTitle>
        <BannerDescription>
          Só consulta. Para agendar, remarcar ou cobrar, espere a internet voltar.
        </BannerDescription>
      </Banner>
      {agenda ? (
        <SavedAgenda agenda={agenda} />
      ) : (
        <EmptyState
          icon={<CalendarDays aria-hidden />}
          title="Agenda indisponível sem internet"
          description="A agenda fica salva neste aparelho quando ela é aberta com internet."
        />
      )}
    </div>
  )
}
