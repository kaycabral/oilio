'use client'

import { pushRecentUnit } from '@/features/units/core/unit-switcher'
import { useCallback, useSyncExternalStore } from 'react'

const CHANGE_EVENT = 'oilio:recent-units'
const EMPTY: readonly string[] = []
const cache = new Map<string, { raw: string | null; ids: readonly string[] }>()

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

function parse(raw: string | null): readonly string[] {
  if (!raw) return EMPTY
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : EMPTY
  } catch {
    return EMPTY
  }
}

function snapshot(key: string): readonly string[] {
  const raw = readRaw(key)
  const hit = cache.get(key)
  if (hit?.raw === raw) return hit.ids
  const ids = parse(raw)
  cache.set(key, { raw, ids })
  return ids
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

/** @remarks Recently used unit ids of an org, kept on this device only. */
export function useRecentUnitIds(orgId: string): {
  recentIds: readonly string[]
  remember: (unitId: string) => void
} {
  const key = storageKey(orgId)
  const recentIds = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => EMPTY,
  )
  const remember = useCallback(
    (unitId: string) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(pushRecentUnit(snapshot(key), unitId)))
        window.dispatchEvent(new Event(CHANGE_EVENT))
      } catch {
        return
      }
    },
    [key],
  )
  return { recentIds, remember }
}
