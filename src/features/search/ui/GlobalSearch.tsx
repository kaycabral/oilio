'use client'

import type { SearchShortcut } from '@/components/nav-items'
import { matchesSearch, searchWords } from '@/domain'
import { loadSearchIndex } from '@/features/search/adapters/search-index.action'
import { searchEntries, type SearchEntry } from '@/features/search/core/search-index'
import { toRoute } from '@/shared/routes'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  type NavItem,
  type NavSection,
} from '@cbrl/design'
import { Package, User } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

function navLinks(sections: readonly NavSection[]): NavItem[] {
  const flatten = (items: readonly NavItem[]): NavItem[] =>
    items.flatMap((item) => [item, ...flatten(item.children ?? [])])
  return sections.flatMap((section) => flatten(section.items))
}

/** @remarks ⌘K / Ctrl+K search (the sidebar "Procurar" row opens it too): quick actions, pages, plus the unit's products and services with price and stock, and customers. The index loads on every open so prices and stock are current. */
export function GlobalSearch({
  open,
  onOpenChange,
  sections,
  shortcuts,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sections: readonly NavSection[]
  shortcuts: readonly SearchShortcut[]
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [entries, setEntries] = useState<SearchEntry[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    loadSearchIndex()
      .then((loaded) => {
        if (!cancelled) setEntries(loaded)
      })
      .catch(() => {
        if (!cancelled) setEntries([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const pages = useMemo(() => {
    const words = searchWords(query)
    return navLinks(sections).filter((link) => matchesSearch(words, [link.label]))
  }, [sections, query])
  const actions = useMemo(() => {
    const words = searchWords(query)
    if (words.length === 0) return shortcuts.filter((s) => !s.href.includes('?status='))
    return shortcuts.filter((s) => matchesSearch(words, [s.label, s.keywords]))
  }, [shortcuts, query])
  const found = useMemo(() => searchEntries(entries, query), [entries, query])

  function close() {
    onOpenChange(false)
    setQuery('')
  }

  function go(href: string | null) {
    if (!href) return
    close()
    router.push(toRoute(href))
  }

  const hasQuery = query.trim().length > 0

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title="Procurar"
      description="Produtos, preços, clientes e páginas"
      commandProps={{ shouldFilter: false }}
    >
      <CommandInput
        autoComplete="off"
        value={query}
        onValueChange={setQuery}
        placeholder="Procurar produto, código, cliente ou página…"
      />
      <CommandList>
        <CommandEmpty>{loading && hasQuery ? 'Carregando…' : 'Nada encontrado.'}</CommandEmpty>
        {actions.length > 0 ? (
          <CommandGroup heading="Ações">
            {actions.map(({ href, label, icon: Icon }) => (
              <CommandItem key={href} value={`action:${href}`} onSelect={() => go(href)}>
                <Icon aria-hidden />
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {found.item.length > 0 ? (
          <CommandGroup heading="Produtos e serviços">
            {found.item.map((entry) => (
              <CommandItem
                key={`item:${entry.id}`}
                value={`item:${entry.id}`}
                onSelect={() => go(entry.href)}
              >
                <Package aria-hidden />
                <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {entry.detail}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {found.customer.length > 0 ? (
          <CommandGroup heading="Clientes">
            {found.customer.map((entry) => (
              <CommandItem
                key={`customer:${entry.id}`}
                value={`customer:${entry.id}`}
                onSelect={() => go(entry.href)}
              >
                <User aria-hidden />
                <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {entry.detail}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {pages.length > 0 ? (
          <CommandGroup heading="Páginas">
            {pages.map(({ href, label, icon: Icon }) => (
              <CommandItem key={href} value={`page:${href}`} onSelect={() => go(href)}>
                <Icon aria-hidden />
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  )
}
