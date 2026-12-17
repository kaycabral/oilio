'use client'

import type { Commission, MemberServiceCommission } from '@/domain'
import type { DraftItem } from '@/features/orders/core/order-draft'
import { lineCommission } from '@/features/orders/core/order-helpers'
import type { OrgMember } from '@/shared/org/membership'
import { Typography } from '@cbrl/design'
import { ShoppingBag } from 'lucide-react'
import type { ReactNode } from 'react'
import { OrderItemRow } from './OrderItemRow'

export function Section({
  title,
  aside,
  children,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Typography variant="section" as="h3">
          {title}
        </Typography>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function ItemsSection({
  items,
  members,
  serviceMembers,
  memberByUserId,
  editable,
  subscriptionCoverage,
  memberCommissions,
  commissions,
  notices,
  onChange,
  onRemove,
  addForm,
}: {
  items: DraftItem[]
  memberCommissions: MemberServiceCommission[]
  commissions: Commission[]
  members: OrgMember[]
  serviceMembers: OrgMember[]
  memberByUserId: Record<string, OrgMember>
  editable: boolean
  subscriptionCoverage: { remaining: number | null } | null
  notices: string[]
  onChange: (key: string, patch: Partial<DraftItem>) => void
  onRemove: (key: string) => void
  addForm: ReactNode
}) {
  return (
    <Section
      title="Itens"
      aside={
        items.length > 0 ? (
          <span className="text-muted-foreground text-xs tabular-nums">
            {items.length} {items.length === 1 ? 'item' : 'itens'}
          </span>
        ) : null
      }
    >
      {items.length > 0 ? (
        <ul className="divide-border border-border divide-y rounded-lg border">
          {items.map((item) => (
            <OrderItemRow
              key={item.key}
              item={item}
              members={item.kind === 'service' ? serviceMembers : members}
              memberByUserId={memberByUserId}
              editable={editable}
              subscriptionCoverage={subscriptionCoverage}
              commission={lineCommission(item, memberCommissions, commissions)}
              onRemove={() => onRemove(item.key)}
              onChange={(patch) => onChange(item.key, patch)}
            />
          ))}
        </ul>
      ) : (
        <div className="border-border text-muted-foreground text-ui flex flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-6 text-center">
          <ShoppingBag className="size-5" aria-hidden="true" />
          Nenhum item ainda. Adicione serviços ou produtos abaixo.
        </div>
      )}
      {notices.length > 0 ? (
        <ul className="text-muted-foreground text-ui flex flex-col gap-1" aria-live="polite">
          {notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      ) : null}
      {addForm}
    </Section>
  )
}
