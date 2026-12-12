'use client'

import { toRoute } from '@/shared/routes'
import { SegmentedControl, SegmentedControlItem } from '@cbrl/design'
import { LayoutGrid, ScanBarcode } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'

export const POS_PATH = '/pos'
const LAST_MANAGE_PATH_KEY = 'oilio:last-manage-path'
const DEFAULT_MANAGE_PATH = '/orders?status=open'

export function isPosPath(pathname: string): boolean {
  return pathname === POS_PATH || pathname.startsWith(`${POS_PATH}/`)
}

function readLastManagePath(): string {
  try {
    return window.sessionStorage.getItem(LAST_MANAGE_PATH_KEY) ?? DEFAULT_MANAGE_PATH
  } catch {
    return DEFAULT_MANAGE_PATH
  }
}

/** @remarks Keeps the last management page so "Gestão" returns where the user left. */
export function useRememberManagePath() {
  const pathname = usePathname()
  useEffect(() => {
    if (isPosPath(pathname)) return
    try {
      window.sessionStorage.setItem(LAST_MANAGE_PATH_KEY, `${pathname}${window.location.search}`)
    } catch {
      return
    }
  }, [pathname])
}

/**
 * @remarks "Gestão | Caixa": flips the whole app between the management shell
 * and the full-screen checkout, as Claude flips between Chat and Code.
 */
export function ModeSwitch({ className }: { className?: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const mode = isPosPath(pathname) ? 'pos' : 'manage'

  return (
    <SegmentedControl
      aria-label="Modo do app"
      className={className}
      value={mode}
      onValueChange={(next) => {
        if (next === mode) return
        router.push(toRoute(next === 'pos' ? POS_PATH : readLastManagePath()))
      }}
    >
      <SegmentedControlItem value="manage" aria-label="Gestão">
        <LayoutGrid aria-hidden="true" />
        Gestão
      </SegmentedControlItem>
      <SegmentedControlItem value="pos" aria-label="Caixa">
        <ScanBarcode aria-hidden="true" />
        Caixa
      </SegmentedControlItem>
    </SegmentedControl>
  )
}
