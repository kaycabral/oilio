'use client'

import { offlineEnabled, syncServiceWorker } from '@/shared/offline/service-worker'
import { useEffect } from 'react'

export function ServiceWorker() {
  useEffect(() => {
    void syncServiceWorker(offlineEnabled(process.env.NEXT_PUBLIC_OFFLINE)).catch(() => undefined)
  }, [])
  return null
}
