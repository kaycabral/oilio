'use client'

import {
  NO_RECENT_UNITS,
  rememberUnit,
  type RecentUnits,
} from '@/features/units/core/unit-switcher'
import { useCallback, useSyncExternalStore } from 'react'

const CHANGE_EVENT = 'oilio:recent-units'
const cache = new Map<string, { raw: string | null; recent: RecentUnits }>()

function storageKey(orgId: string): string {
  return `oilio:recent-units:${orgId}`
}

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function ids(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

/** @remarks Also reads the older plain list of ids (most recent first). */
function parse(raw: string | null): RecentUnits {
  if (!raw) return NO_RECENT_UNITS
  try {
    const value: unknown = JSON.parse(raw)
    if (Array.isArray(value)) return { shown: ids(value), used: ids(value) }
    if (typeof value === 'object' && value !== null && 'shown' in value && 'used' in value) {
      return { shown: ids(value.shown), used: ids(value.used) }
    }
    return NO_RECENT_UNITS
  } catch {
    return NO_RECENT_UNITS
  }
}

function snapshot(key: string): RecentUnits {
  const raw = readRaw(key)
  const hit = cache.get(key)
  if (hit?.raw === raw) return hit.recent
  const recent = parse(raw)
  cache.set(key, { raw, recent })
  return recent
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

type SwitchUnits = readonly { id: string; name: string }[]

/** @remarks The account menu's quick list of an org, kept on this device only. */
export function useRecentUnits(orgId: string): {
  recent: RecentUnits
  remember: (unitId: string, units: SwitchUnits, activeUnitId: string | null) => void
} {
  const key = storageKey(orgId)
  const recent = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => NO_RECENT_UNITS,
  )
  const remember = useCallback(
    (unitId: string, units: SwitchUnits, activeUnitId: string | null) => {
      try {
        const next = rememberUnit(snapshot(key), units, activeUnitId, unitId)
        window.localStorage.setItem(key, JSON.stringify(next))
        window.dispatchEvent(new Event(CHANGE_EVENT))
      } catch {
        return
      }
    },
    [key],
  )
  return { recent, remember }
}
