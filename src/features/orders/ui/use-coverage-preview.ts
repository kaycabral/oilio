'use client'

import { previewOrder } from '@/features/orders/adapters/save-order.actions'
import {
  previewKey,
  type CoveragePreview,
  type DraftChanges,
} from '@/features/orders/core/order-draft'
import { useEffect, useState } from 'react'

/** @remarks Asks the server how plan coverage resolves for the current draft (read-only), keeping only the answer for the latest customer and lines. */
export function useCoveragePreview(
  orderId: string | null,
  input: DraftChanges,
  enabled: boolean,
): CoveragePreview | null {
  const key = previewKey(input)
  const [result, setResult] = useState<{ key: string; preview: CoveragePreview } | null>(null)

  useEffect(() => {
    if (!enabled) return
    let live = true
    void previewOrder({ orderId, ...input }).then((res) => {
      if (live && res.ok) {
        setResult({
          key: previewKey(input),
          preview: {
            kept: res.kept,
            added: res.added,
            notices: res.notices,
            subscription: res.subscription,
          },
        })
      }
    })
    return () => {
      live = false
    }
  }, [orderId, input, enabled])

  return enabled && result?.key === key ? result.preview : null
}
