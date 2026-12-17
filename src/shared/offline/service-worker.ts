import { forgetOfflineAgenda } from './offline-agenda-storage'

export const SERVICE_WORKER_URL = '/sw.js'

export function offlineEnabled(value: string | undefined): boolean {
  return value?.trim().toLowerCase() !== 'off'
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
    request.onblocked = () => resolve()
  })
}

export async function forgetOfflinePages(): Promise<void> {
  if (typeof window === 'undefined') return
  forgetOfflineAgenda()
  if ('indexedDB' in window) await deleteDatabase('oilio-pos')
  if ('caches' in window) await window.caches.delete('oilio-pages-v1').catch(() => false)
}

async function removeServiceWorkers(): Promise<void> {
  const registrations = await navigator.serviceWorker.getRegistrations()
  await Promise.all(registrations.map((registration) => registration.unregister()))
  if ('caches' in window) {
    const keys = await window.caches.keys()
    await Promise.all(
      keys.filter((key) => key.startsWith('oilio-')).map((key) => window.caches.delete(key)),
    )
  }
}

export async function syncServiceWorker(enabled: boolean): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  if (!enabled) {
    await removeServiceWorkers()
    return
  }
  await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: '/' })
}
