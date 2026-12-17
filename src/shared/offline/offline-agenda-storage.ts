export const OFFLINE_AGENDA_STORAGE_KEY = 'oilio:agenda:offline'
export const OFFLINE_AGENDA_CHANGED = 'oilio:agenda:offline-changed'

function storage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function announce(): void {
  window.dispatchEvent(new Event(OFFLINE_AGENDA_CHANGED))
}

export function readOfflineAgenda(): string | null {
  return storage()?.getItem(OFFLINE_AGENDA_STORAGE_KEY) ?? null
}

export function saveOfflineAgenda(raw: string): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(OFFLINE_AGENDA_STORAGE_KEY, raw)
  } catch {
    return
  }
  announce()
}

export function forgetOfflineAgenda(): void {
  const store = storage()
  if (!store) return
  store.removeItem(OFFLINE_AGENDA_STORAGE_KEY)
  announce()
}

export function subscribeOfflineAgenda(onChange: () => void): () => void {
  window.addEventListener(OFFLINE_AGENDA_CHANGED, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(OFFLINE_AGENDA_CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}
