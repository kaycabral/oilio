import { forgetOfflinePages } from '@/shared/offline/service-worker'
import { getSupabaseBrowserClient } from '@cbrl/supabase/client'

export async function signOutClient(): Promise<void> {
  await forgetOfflinePages()
  await getSupabaseBrowserClient()
    ?.auth.signOut({ scope: 'local' })
    .catch(() => undefined)
}

export async function signOutToLogin(): Promise<void> {
  await signOutClient()
  window.location.replace('/login')
}
