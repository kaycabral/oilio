'use client'

import { Badge, List } from '@cbrl/design'
import { Scissors } from 'lucide-react'
import Link from 'next/link'

export type PublicServiceRow = {
  id: string
  name: string
  href: string
  detail: string
  price: string
  covered: boolean
}

export function PublicServiceList({ rows }: { rows: readonly PublicServiceRow[] }) {
  return (
    <List
      items={rows}
      getKey={(row) => row.id}
      linkComponent={Link}
      renderItem={(row) => ({
        icon: <Scissors />,
        title: row.name,
        badge: row.covered ? <Badge variant="success">no seu plano</Badge> : undefined,
        description: row.detail || undefined,
        trailing: row.price,
        href: row.href,
      })}
    />
  )
}
