'use client'

import { toRoute } from '@/shared/routes'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Kbd,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  useIsMobile,
} from '@cbrl/design'
import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Fragment, useState } from 'react'
import type { NavRowAction, NavRowExtra } from './nav-items'
import { useShellCreate } from './shell-create-host'

function stop(e: React.SyntheticEvent): void {
  e.preventDefault()
  e.stopPropagation()
}

const NAV_TOOLTIP =
  'dark:bg-[#303030] dark:text-foreground rounded-md px-2 py-[3px] text-[13px] [&>span:last-child]:hidden'

const REVEAL =
  'ms-auto opacity-0 transition-opacity group-hover/nav-row:opacity-100 group-has-[:focus-visible]/nav-row:opacity-100 data-[open=true]:opacity-100'

/** Prototype of the Claude sidebar hover: a shortcut hint, or a "+" (one action runs, several open a menu). */
export function NavRowExtras({ extra }: { extra: NavRowExtra | undefined }) {
  const isMobile = useIsMobile()
  const router = useRouter()
  const openDialog = useShellCreate()
  const [open, setOpen] = useState(false)
  if (!extra || isMobile) return null

  if (extra.actions.length === 0) {
    return extra.shortcut ? (
      <Kbd aria-hidden className={REVEAL}>
        {extra.shortcut}
      </Kbd>
    ) : null
  }

  const go = (action: NavRowAction) =>
    'dialog' in action ? openDialog(action.dialog) : router.push(toRoute(action.href))
  const [single] = extra.actions
  const button = (label: string, onClick?: (e: React.MouseEvent) => void) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      data-open={open}
      data-nav-row-action=""
      className={`${REVEAL} -me-1 size-6 [&_svg]:size-4`}
      onClick={(e) => {
        stop(e)
        onClick?.(e)
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Plus />
    </Button>
  )

  const withTooltip = (label: string, trigger: React.ReactNode) => (
    <Tooltip open={open ? false : undefined}>
      <TooltipTrigger asChild>{trigger}</TooltipTrigger>
      <TooltipContent side="top" sideOffset={4} className={NAV_TOOLTIP}>
        {label}
      </TooltipContent>
    </Tooltip>
  )

  if (extra.actions.length === 1 && single)
    return withTooltip(
      single.label,
      button(single.label, () => go(single)),
    )

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      {withTooltip(
        extra.actionsLabel,
        <DropdownMenuTrigger asChild>{button(extra.actionsLabel)}</DropdownMenuTrigger>,
      )}
      <DropdownMenuContent
        side="right"
        align="start"
        className="min-w-44"
        onClick={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {extra.actions.map((action, i) => (
          <Fragment key={action.label}>
            {i > 0 && 'dialog' in (extra.actions[i - 1] ?? {}) && !('dialog' in action) ? (
              <DropdownMenuSeparator />
            ) : null}
            <DropdownMenuItem onSelect={() => go(action)}>
              <action.icon aria-hidden />
              {action.label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
