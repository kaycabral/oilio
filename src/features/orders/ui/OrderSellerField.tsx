'use client'

import type { OrderItemKind } from '@/domain'
import { attributionFieldLabel } from '@/features/orders/core/order-detail-format'
import type { DraftItem } from '@/features/orders/core/order-draft'
import type { OrgMember } from '@/shared/org/membership'
import {
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'

/** @remarks The one professional of the sale (#487): who performs its service, or who sells it when it has none. */
export function OrderSellerField({
  editable,
  items,
  sellerUserId,
  members,
  serviceMembers,
  catalogKinds,
  onChange,
}: {
  editable: boolean
  items: readonly DraftItem[]
  sellerUserId: string
  members: OrgMember[]
  serviceMembers: OrgMember[]
  catalogKinds: readonly OrderItemKind[]
  onChange: (sellerUserId: string) => void
}) {
  if (!editable) return null
  const hasService = items.some((item) => item.kind === 'service')
  const candidates = hasService ? serviceMembers : members
  const label = attributionFieldLabel(
    hasService ? 'service' : (items[0]?.kind ?? null),
    catalogKinds,
  )
  return (
    <Field className="sm:max-w-xs">
      <FieldLabel htmlFor="order-seller">{label}</FieldLabel>
      <Select value={sellerUserId} onValueChange={onChange} disabled={candidates.length === 0}>
        <SelectTrigger id="order-seller" className="w-full">
          <SelectValue placeholder="Selecione…" />
        </SelectTrigger>
        <SelectContent>
          {candidates.map((m) => (
            <SelectItem key={m.userId} value={m.userId}>
              {m.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
