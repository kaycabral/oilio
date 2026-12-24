'use client'

import {
  AppBarActions,
  AppBarButton,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@cbrl/design'
import { Package, Plus, Receipt, ScanBarcode, Tag } from 'lucide-react'

type CreateEntry = { label: string; icon: typeof Package; onSelect: () => void }

export function CatalogCreateMenu({
  onNewItem,
  onNewCategory,
  onScan,
  onTaxReview,
}: {
  onNewItem?: () => void
  onNewCategory?: () => void
  onScan?: () => void
  onTaxReview?: () => void
}) {
  const entries: CreateEntry[] = []
  if (onNewItem) entries.push({ label: 'Item', icon: Package, onSelect: onNewItem })
  if (onNewCategory) entries.push({ label: 'Categoria', icon: Tag, onSelect: onNewCategory })
  if (entries.length === 0) return null

  const content = (
    <DropdownMenuContent align="end" className="min-w-44">
      {entries.map((e) => (
        <DropdownMenuItem key={e.label} onSelect={e.onSelect}>
          <e.icon aria-hidden />
          {e.label}
        </DropdownMenuItem>
      ))}
      {onScan ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onScan}>
            <ScanBarcode aria-hidden />
            Escanear produtos
          </DropdownMenuItem>
        </>
      ) : null}
      {onTaxReview ? (
        <DropdownMenuItem onSelect={onTaxReview}>
          <Receipt aria-hidden />
          Revisar tributação
        </DropdownMenuItem>
      ) : null}
    </DropdownMenuContent>
  )

  return (
    <>
      <AppBarActions>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <AppBarButton aria-label="Novo">
              <Plus />
            </AppBarButton>
          </DropdownMenuTrigger>
          {content}
        </DropdownMenu>
      </AppBarActions>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Novo" className="max-md:hidden">
            <Plus />
          </Button>
        </DropdownMenuTrigger>
        {content}
      </DropdownMenu>
    </>
  )
}
