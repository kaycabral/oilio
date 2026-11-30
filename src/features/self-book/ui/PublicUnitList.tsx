'use client'

import { List } from '@cbrl/design'
import { Store } from 'lucide-react'
import Link from 'next/link'

export type PublicUnitRow = {
  id: string
  name: string
  href: string
  detail: string
}

export function PublicUnitList({ rows }: { rows: readonly PublicUnitRow[] }) {
  return (
    <List
      items={rows}
      getKey={(row) => row.id}
      linkComponent={Link}
      renderItem={(row) => ({
        icon: <Store />,
        title: row.name,
        description: row.detail || undefined,
        href: row.href,
      })}
    />
  )
}
