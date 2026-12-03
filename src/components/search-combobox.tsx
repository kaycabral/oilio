'use client'

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@cbrl/design'
import { ChevronsUpDown, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

export type SearchComboboxOption = {
  value: string
  label: string
  detail?: string
  keywords?: readonly string[]
}

const MAX_RESULTS = 50

export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

/** @remarks Options matching every word of `query` (accent- and case-insensitive) in the label, detail or keywords; digits also match digits-only keywords, so "9999" finds "(11) 99999-0000". Capped at `limit`. */
export function filterOptions(
  options: readonly SearchComboboxOption[],
  query: string,
  limit = MAX_RESULTS,
): SearchComboboxOption[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return options.slice(0, limit)
  const matches: SearchComboboxOption[] = []
  for (const option of options) {
    const haystack = normalizeSearch(
      [option.label, option.detail ?? '', ...(option.keywords ?? [])].join(' '),
    )
    const digits = haystack.replace(/\D/g, '')
    const hit = words.every((w) => {
      if (haystack.includes(w)) return true
      const wordDigits = w.replace(/\D/g, '')
      return wordDigits.length > 0 && wordDigits === w && digits.includes(wordDigits)
    })
    if (hit) matches.push(option)
    if (matches.length >= limit) break
  }
  return matches
}

export function SearchCombobox({
  id,
  name,
  options,
  value,
  onValueChange,
  placeholder,
  searchPlaceholder,
  emptyLabel,
  required,
  create,
}: {
  id?: string
  name: string
  options: readonly SearchComboboxOption[]
  value: string
  onValueChange: (value: string) => void
  placeholder: string
  searchPlaceholder: string
  emptyLabel: string
  required?: boolean
  create?: { label: (query: string) => string; onCreate: (query: string) => void }
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const results = useMemo(() => filterOptions(options, query), [options, query])
  const selected = options.find((o) => o.value === value)
  const nativeRef = useRef<HTMLSelectElement>(null)
  useEffect(() => {
    nativeRef.current?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [value])

  function close() {
    setOpen(false)
    setQuery('')
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true)
        else close()
      }}
    >
      <select
        ref={nativeRef}
        name={name}
        required={required}
        value={value}
        onChange={() => undefined}
        hidden
        aria-hidden="true"
        tabIndex={-1}
      >
        <option value="" />
        {value ? <option value={value} /> : null}
      </select>
      <PopoverTrigger asChild>
        <InputGroup className="cursor-pointer">
          <InputGroupInput
            id={id}
            readOnly
            role="combobox"
            aria-expanded={open}
            aria-haspopup="listbox"
            className="cursor-pointer"
            placeholder={placeholder}
            value={selected ? [selected.label, selected.detail].filter(Boolean).join(' · ') : ''}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                e.preventDefault()
                setOpen(true)
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            <ChevronsUpDown aria-hidden="true" />
          </InputGroupAddon>
        </InputGroup>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder={searchPlaceholder} value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>{emptyLabel}</CommandEmpty>
            {results.length > 0 ? (
              <CommandGroup>
                {results.map((o) => (
                  <CommandItem
                    key={o.value}
                    value={o.value}
                    onSelect={() => {
                      onValueChange(o.value)
                      close()
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.detail ? (
                      <span className="text-muted-foreground shrink-0 text-xs">{o.detail}</span>
                    ) : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {create ? (
              <CommandGroup forceMount>
                <CommandItem
                  forceMount
                  value="__create__"
                  onSelect={() => {
                    create.onCreate(query.trim())
                    close()
                  }}
                >
                  <Plus aria-hidden="true" />
                  {create.label(query.trim())}
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
