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

const ONLINE_PROBE_MS = 2000

function useReturnWhenOnline(): void {
  useEffect(() => {
    let active = true
    const back = async () => {
      if (!navigator.onLine) return
      try {
        const response = await fetch('/agenda', { method: 'HEAD', cache: 'no-store' })
        if (active && response.ok) window.location.reload()
      } catch {
        return
      }
    }
    const onOnline = () => void back()
    window.addEventListener('online', onOnline)
    const probe = window.setInterval(onOnline, ONLINE_PROBE_MS)
    return () => {
      active = false
      window.clearInterval(probe)
      window.removeEventListener('online', onOnline)
    }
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
