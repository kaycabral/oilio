'use client'

import { serializeOfflineAgenda, type OfflineAgenda } from '@/features/agenda/core/offline-agenda'
import { saveOfflineAgenda } from '@/shared/offline/offline-agenda-storage'
import { useEffect } from 'react'

export function OfflineAgendaSaver({ agenda }: { agenda: OfflineAgenda | null }) {
  useEffect(() => {
    if (agenda) saveOfflineAgenda(serializeOfflineAgenda(agenda))
  }, [agenda])
  return null
}
