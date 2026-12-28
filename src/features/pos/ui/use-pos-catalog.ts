'use client'

import { syncPosCatalog } from '@/features/pos/adapters/pos-catalog.actions'
import type { PosProduct } from '@/features/pos/core/cart'
import {
  applyCatalogChanges,
  parseStoredCatalog,
  sinceFor,
  type StoredCatalog,
} from '@/features/pos/core/pos-catalog'
import { useCallback, useEffect, useRef, useState } from 'react'

const DB_NAME = 'oilio-pos'
const STORE = 'catalog'
const REFRESH_EVERY_MS = 5 * 60_000

export type CatalogStatus = 'loading' | 'ready' | 'unavailable'

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
}

async function readStored(unitId: string): Promise<StoredCatalog | null> {
  const db = await openDb()
  if (db === null) return null
  return new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(unitId)
    request.onsuccess = () => resolve(parseStoredCatalog(request.result))
    request.onerror = () => resolve(null)
  })
}

async function writeStored(unitId: string, catalog: StoredCatalog): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(catalog, unitId)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}

/**
 * @remarks The unit's checkout catalog lives on the device: it opens at once
 * (and without network) from the last copy, then only what changed since is
 * fetched.
 */
export function usePosCatalog(unitId: string) {
  const [products, setProducts] = useState<readonly PosProduct[]>([])
  const [status, setStatus] = useState<CatalogStatus>('loading')
  const current = useRef<StoredCatalog | null>(null)
  const syncing = useRef(false)

  const refresh = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return
    syncing.current = true
    try {
      const since = sinceFor(current.current, new Date())
      const result = await syncPosCatalog({ unitId, since })
      if (!result.ok) return
      const next = applyCatalogChanges(current.current, result.changes, {
        since,
        syncedAt: result.syncedAt,
      })
      current.current = next
      setProducts(next.products)
      setStatus('ready')
      await writeStored(unitId, next)
    } catch {
      return
    } finally {
      syncing.current = false
    }
  }, [unitId])

  useEffect(() => {
    let alive = true
    current.current = null
    void readStored(unitId).then(async (stored) => {
      if (!alive) return
      if (stored) {
        current.current = stored
        setProducts(stored.products)
        setStatus('ready')
      }
      await refresh()
      if (alive && current.current === null) setStatus('unavailable')
    })
    const timer = window.setInterval(() => void refresh(), REFRESH_EVERY_MS)
    const onOnline = () => void refresh()
    window.addEventListener('online', onOnline)
    return () => {
      alive = false
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
    }
  }, [refresh, unitId])

  return { products, status, refresh }
}
