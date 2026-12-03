'use client'

import { createContext, useContext } from 'react'

type SettingsModalContextValue = {
  reload: () => Promise<void>
}

const SettingsModalContext = createContext<SettingsModalContextValue | null>(null)

export const SettingsModalProvider = SettingsModalContext.Provider

export function useSettingsReload(): (() => void) | null {
  const reload = useContext(SettingsModalContext)?.reload
  return reload ? () => void reload() : null
}
