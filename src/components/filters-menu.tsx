'use client'

import {
  AppBarActions,
  AppBarButton,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuDrill,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@cbrl/design'
import { ListFilter } from 'lucide-react'

export type FilterMenuChoice = {
  key: string
  label: string
  value: string
  allValue?: string
  allLabel?: string
  options: readonly { value: string; label: string }[]
  onChange: (value: string) => void
}

const DEFAULT_ALL = 'all'

function isActive(choice: FilterMenuChoice): boolean {
  return choice.value !== (choice.allValue ?? DEFAULT_ALL)
}

function currentLabel(choice: FilterMenuChoice): string {
  const option = choice.options.find((o) => o.value === choice.value)
  return option?.label ?? choice.allLabel ?? ''
}

export function FiltersMenu({
  choices,
  onClear,
}: {
  choices: readonly FilterMenuChoice[]
  onClear: () => void
}) {
  const count = choices.filter(isActive).length
  const label = count > 0 ? `Filtros (${count})` : 'Filtros'

  const content = (
    <DropdownMenuContent align="end" className="w-72">
      {choices.map((choice) => (
        <DropdownMenuDrill key={choice.key} label={choice.label} value={currentLabel(choice)}>
          <DropdownMenuRadioGroup value={choice.value} onValueChange={choice.onChange}>
            {choice.allLabel === undefined ? null : (
              <DropdownMenuRadioItem value={choice.allValue ?? DEFAULT_ALL}>
                {choice.allLabel}
              </DropdownMenuRadioItem>
            )}
            {choice.options.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuDrill>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={count === 0} onSelect={onClear}>
        Limpar filtros
      </DropdownMenuItem>
    </DropdownMenuContent>
  )

  return (
    <>
      <AppBarActions>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <AppBarButton aria-label={label}>
              <ListFilter />
              {count > 0 ? (
                <span
                  aria-hidden
                  className="bg-primary absolute top-1.5 right-1.5 size-2.5 rounded-full"
                />
              ) : null}
            </AppBarButton>
          </DropdownMenuTrigger>
          {content}
        </DropdownMenu>
      </AppBarActions>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="max-md:hidden" aria-label={label}>
            <ListFilter aria-hidden /> Filtros
            {count > 0 ? <Badge>{count}</Badge> : null}
          </Button>
        </DropdownMenuTrigger>
        {content}
      </DropdownMenu>
    </>
  )
}
