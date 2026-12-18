'use client'

import { Button, Collapsible, CollapsibleContent, CollapsibleTrigger } from '@cbrl/design'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'

export function EmissionFields({
  enabled,
  summary,
  children,
}: {
  enabled: boolean
  summary: string
  children: ReactNode
}) {
  return (
    <Collapsible open={enabled} className="flex flex-col gap-3">
      {enabled ? null : <p className="text-ui text-muted-foreground">{summary}</p>}
      <CollapsibleContent forceMount hidden={!enabled} className="flex flex-col gap-3">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}

export function TechnicalBlock({
  title,
  defaultOpen = false,
  children,
}: {
  title: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost">
          {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
          {title}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent forceMount hidden={!open} className="flex flex-col gap-3 pt-3">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}
