import { EmptyState } from '@cbrl/design'
import type { ReactNode } from 'react'

export function FilteredEmpty({ header, title }: { header: ReactNode; title: string }) {
  return (
    <div data-slot="list-root" className="flex flex-col gap-4">
      {header}
      <EmptyState title={title} />
    </div>
  )
}
