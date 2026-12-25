'use client'

import { createContext, useContext, useEffect, useRef } from 'react'

const FiscalChangedContext = createContext<(() => void) | null>(null)

export const FiscalChangedProvider = FiscalChangedContext.Provider

export function useFiscalChanged(): () => void {
  const notify = useContext(FiscalChangedContext)
  return notify ?? noop
}

export function useNotifyOnSuccess(state: { ok: boolean; message?: string }): void {
  const notify = useFiscalChanged()
  const latest = useRef(notify)
  useEffect(() => {
    latest.current = notify
  })
  useEffect(() => {
    if (state.ok && state.message) latest.current()
  }, [state])
}

function noop() {}
