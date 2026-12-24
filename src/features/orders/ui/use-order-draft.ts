'use client'

import type { DiscountMode } from '@/domain'
import {
  draftChanges,
  hasDraftChanges,
  hasPreviewInput,
  initialDraft,
  withPreview,
  withSaleSeller,
  type DraftItem,
  type OrderDraft,
} from '@/features/orders/core/order-draft'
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

/** @remarks Local edits of the sale plus the server's read-only coverage preview; `draft` is what the dialog shows, `changes` is what Done saves. Edits are dropped when the route is hidden (Activity keeps it mounted), so reopening a sale never shows unsaved changes. */
export function useOrderDraft(props: OrderDetailProps, editable: boolean) {
  const candidates = useMemo(
    () => ({ service: props.serviceMembers, any: props.members }),
    [props.serviceMembers, props.members],
  )
  const saved = useMemo(
    () => initialDraft(props.order, props.customer, props.currentUserId),
    [props.order, props.customer, props.currentUserId],
  )
  const original = useMemo(() => {
    const seller = withSaleSeller(saved, '', candidates).sellerUserId
    return withSaleSeller(saved, seller, candidates)
  }, [saved, candidates])
  const [rawDraft, setDraft] = useState<OrderDraft>(saved)
  const localDraft = useMemo(
    () => withSaleSeller(rawDraft, original.sellerUserId, candidates),
    [rawDraft, original.sellerUserId, candidates],
  )
  const originalRef = useRef(saved)
  useLayoutEffect(() => {
    originalRef.current = saved
  }, [saved])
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
        sellerUserId: localDraft.sellerUserId,
        discount: original.discount,
        discountMode: original.discountMode,
      }),
    [original, localDraft.customer, localDraft.items, localDraft.sellerUserId],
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
    setSeller: (sellerUserId: string) => setDraft((d) => ({ ...d, sellerUserId })),
    addItem: (item: DraftItem) => setDraft((d) => ({ ...d, items: [...d.items, item] })),
    removeItem: (key: string) =>
      setDraft((d) => ({ ...d, items: d.items.filter((i) => i.key !== key) })),
    changeItem: (key: string, patch: Partial<DraftItem>) =>
      setDraft((d) => ({
        ...d,
        items: d.items.map((i) => (i.key === key ? { ...i, ...patch } : i)),
      })),
  }
}
