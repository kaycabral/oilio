'use client'

import { useEffect } from 'react'

/** @remarks Sets `<html data-hydrated>` once the React root hydrates, so E2E only interacts after event handlers are attached. */
export function HydrationMarker() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = 'true'
  }, [])
  return null
}
