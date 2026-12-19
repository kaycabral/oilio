'use client'

import { completePosSale, voidPosSale } from '@/features/pos/adapters/pos.actions'
import {
  discard,
  enqueue,
  offlineSalesKey,
  outcomeOf,
  parseQueue,
  rejected,
  retry,
  serializeQueue,
  settle,
  toSend,
  voidSale,
  waiting,
  type OfflineSale,
  type SendOutcome,
} from '@/features/pos/core/offline-sales'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

const RESEND_EVERY_MS = 30_000

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  )
}

async function send(sale: OfflineSale): Promise<SendOutcome> {
  try {
    if (sale.voided) return outcomeOf(await voidPosSale(sale.clientRef), true)
    const result = await completePosSale({
      clientRef: sale.clientRef,
      soldOfflineAt: sale.soldAt,
      paymentMethod: sale.paymentMethod,
      payments: sale.payments,
      cashReceivedCents: sale.cashReceivedCents,
      invoiceNote: sale.invoiceNote,
      lines: sale.lines,
    })
    return outcomeOf(result)
  } catch {
    return { kind: 'unreachable' }
  }
}

export function useOfflineSales(unitId: string) {
  const key = offlineSalesKey(unitId)
  const [queue, setQueue] = useState<OfflineSale[]>([])
  const [lastSentAt, setLastSentAt] = useState<Date | null>(null)
  const sending = useRef(false)
  const online = useOnline()

  const read = useCallback(() => parseQueue(window.localStorage.getItem(key)), [key])

  const write = useCallback(
    (next: OfflineSale[]) => {
      try {
        if (next.length === 0) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, serializeQueue(next))
      } catch {
        return
      }
      setQueue(next)
    },
    [key],
  )

  const flush = useCallback(async () => {
    if (sending.current || !navigator.onLine) return
    sending.current = true
    try {
      for (const sale of toSend(read())) {
        const outcome = await send(sale)
        write(settle(read(), sale.clientRef, outcome))
        if (outcome.kind === 'unreachable') break
        if (outcome.kind === 'sent') setLastSentAt(new Date())
      }
    } finally {
      sending.current = false
    }
  }, [read, write])

  useEffect(() => {
    setQueue(read())
    void flush()
    const timer = window.setInterval(() => void flush(), RESEND_EVERY_MS)
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) setQueue(read())
    }
    const onOnline = () => void flush()
    window.addEventListener('online', onOnline)
    window.addEventListener('storage', onStorage)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('storage', onStorage)
    }
  }, [flush, key, read])

  const keep = useCallback(
    (sale: OfflineSale) => {
      write(enqueue(read(), sale))
    },
    [read, write],
  )

  return {
    online,
    waiting: waiting(queue),
    rejected: rejected(queue),
    lastSentAt,
    keep,
    flush,
    retry: (clientRef: string) => {
      write(retry(read(), clientRef))
      void flush()
    },
    discard: (clientRef: string) => write(discard(read(), clientRef)),
    undo: (clientRef: string) => {
      write(voidSale(read(), clientRef))
      void flush()
    },
  }
}
