'use client'

import { toRoute } from '@/shared/routes'
import type { NavSection } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { navRowExtra, type NavOrgSignals, type NavRowAction } from './nav-items'
import { useShellCreate } from './shell-create-host'

/** @remarks The pages with their "+" quick actions, drawn by the design system's `AppShell`. */
export function useNavRowActions(sections: NavSection[], signals: NavOrgSignals): NavSection[] {
  const router = useRouter()
  const openDialog = useShellCreate()
  const run = (action: NavRowAction) =>
    'dialog' in action ? openDialog(action.dialog) : router.push(toRoute(action.href))

  return sections.map((section) => ({
    ...section,
    items: section.items.map((item) => {
      const extra = navRowExtra(item, signals)
      if (!extra) return item
      return {
        ...item,
        rowActions: {
          label: extra.actionsLabel,
          items: extra.actions.map((action, i) => ({
            label: action.label,
            icon: action.icon,
            onSelect: () => run(action),
            separatorBefore: 'href' in action && 'dialog' in (extra.actions[i - 1] ?? {}),
          })),
        },
      }
    }),
  }))
}
