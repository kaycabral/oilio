'use client'

import {
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@cbrl/design'
import { Check, ChevronsUpDown } from 'lucide-react'
import { useState } from 'react'

export type MultiSelectOption = { value: string; label: string }

const SEARCH_FROM = 7

export function multiSelectSummary({
  options,
  selected,
  all,
  allLabel,
  placeholder,
  countLabel,
}: {
  options: readonly MultiSelectOption[]
  selected: ReadonlySet<string>
  all: boolean
  allLabel: string
  placeholder: string
  countLabel: (count: number) => string
}): string {
  if (all) return allLabel
  const picked = options.filter((o) => selected.has(o.value))
  if (picked.length === 0) return placeholder
  if (picked.length <= 2) return picked.map((o) => o.label).join(', ')
  return countLabel(picked.length)
}

export function MultiSelect({
  id,
  options,
  selected,
  onSelectedChange,
  all,
  onAllChange,
  allLabel,
  placeholder,
  searchPlaceholder,
  emptyText,
  countLabel,
  invalid,
}: {
  id?: string
  options: readonly MultiSelectOption[]
  selected: ReadonlySet<string>
  onSelectedChange: (next: Set<string>) => void
  all: boolean
  onAllChange: ((all: boolean) => void) | null
  allLabel: string
  placeholder: string
  searchPlaceholder: string
  emptyText: string
  countLabel: (count: number) => string
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const everyValue = options.map((o) => o.value)
  const isChecked = (value: string) => all || selected.has(value)

  function toggleAll(): void {
    if (onAllChange) {
      onAllChange(!all)
      if (all) onSelectedChange(new Set())
      return
    }
    const everyPicked = everyValue.every((v) => selected.has(v))
    onSelectedChange(new Set(everyPicked ? [] : everyValue))
  }

  function toggle(value: string): void {
    const base = all ? new Set(everyValue) : new Set(selected)
    if (base.has(value)) base.delete(value)
    else base.add(value)
    if (all && onAllChange) onAllChange(false)
    onSelectedChange(base)
  }

  const allChecked = onAllChange
    ? all
    : everyValue.length > 0 && everyValue.every((v) => selected.has(v))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {multiSelectSummary({ options, selected, all, allLabel, placeholder, countLabel })}
          </span>
          <ChevronsUpDown className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          {options.length >= SEARCH_FROM ? <CommandInput placeholder={searchPlaceholder} /> : null}
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              <CommandItem value={`__all__ ${allLabel}`} onSelect={toggleAll}>
                <Check className={allChecked ? 'opacity-100' : 'opacity-0'} aria-hidden="true" />
                {allLabel}
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={`${o.label} ${o.value}`}
                  onSelect={() => toggle(o.value)}
                >
                  <Check
                    className={isChecked(o.value) ? 'opacity-100' : 'opacity-0'}
                    aria-hidden="true"
                  />
                  {o.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
