'use client'

import type { DiscountMode } from '@/domain'
import {
  draftChanges,
  hasDraftChanges,
  hasPreviewInput,
  initialDraft,
  withPreview,
  type DraftItem,
  type OrderDraft,
} from '@/features/orders/core/order-draft'
import { withProductSellers } from '@/features/orders/core/order-helpers'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { OrderDetailProps } from './OrderDialog'
import { useCoveragePreview } from './use-coverage-preview'

function planCoverageOf(
  saved: OrderDetailProps['subscriptionCoverage'],
  preview: { subscription: OrderDetailProps['subscriptionCoverage'] } | null,
  customerChanged: boolean,
): OrderDetailProps['subscriptionCoverage'] {
  if (preview) return preview.subscription
  return customerChanged ? null : saved
}

function changedItem(item: DraftItem, patch: Partial<DraftItem>): DraftItem {
  const pinned = patch.attributedUserId !== undefined && item.kind === 'product'
  return pinned ? { ...item, ...patch, autoSeller: false } : { ...item, ...patch }
}

/** @remarks Local edits of the sale plus the server's read-only coverage preview; `draft` is what the dialog shows, `changes` is what Done saves. Edits are dropped when the route is hidden (Activity keeps it mounted), so reopening a sale never shows unsaved changes. */
export function useOrderDraft(props: OrderDetailProps, editable: boolean) {
  const original = useMemo(
    () => initialDraft(props.order, props.customer),
    [props.order, props.customer],
  )
  const [localDraft, setDraft] = useState<OrderDraft>(original)
  const currentUserId = props.currentUserId
  const originalRef = useRef(original)
  useLayoutEffect(() => {
    originalRef.current = original
  }, [original])
  useLayoutEffect(
    () => () => {
      setDraft(originalRef.current)
    },
    [],
  )
  const changes = useMemo(() => draftChanges(original, localDraft), [original, localDraft])
  const coverageInput = useMemo(
    () =>
      draftChanges(original, {
        customer: localDraft.customer,
        items: localDraft.items,
        discount: original.discount,
        discountMode: original.discountMode,
      }),
    [original, localDraft.customer, localDraft.items],
  )
  const preview = useCoveragePreview(
    props.order?.id ?? null,
    coverageInput,
    editable && hasPreviewInput(localDraft) && hasDraftChanges(coverageInput),
  )

  return {
    draft: withPreview(localDraft, preview),
    localDraft,
    changes,
    dirty: hasDraftChanges(changes),
    planCoverage: planCoverageOf(
      props.subscriptionCoverage,
      preview,
      coverageInput.customer !== null,
    ),
    notices: preview?.notices ?? [],
    reset: () => setDraft(originalRef.current),
    setCustomer: (customer: OrderDraft['customer']) => setDraft((d) => ({ ...d, customer })),
    setDiscount: (discount: string) => setDraft((d) => ({ ...d, discount })),
    setDiscountMode: (discountMode: DiscountMode) =>
      setDraft((d) => ({ ...d, discountMode, discount: '' })),
    addItem: (item: DraftItem) =>
      setDraft((d) => ({ ...d, items: withProductSellers([...d.items, item], currentUserId) })),
    removeItem: (key: string) =>
      setDraft((d) => ({
        ...d,
        items: withProductSellers(
          d.items.filter((i) => i.key !== key),
          currentUserId,
        ),
      })),
    changeItem: (key: string, patch: Partial<DraftItem>) =>
      setDraft((d) => ({
        ...d,
        items: withProductSellers(
          d.items.map((i) => (i.key === key ? changedItem(i, patch) : i)),
          currentUserId,
        ),
      })),
  }
}
