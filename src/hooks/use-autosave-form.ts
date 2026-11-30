'use client'

import { useAutosaveForm as useDsAutosaveForm, type AutosaveResult } from '@cbrl/design'
import { useRouter } from 'next/navigation'

export function useAutosaveForm(
  submit: (formData: FormData) => Promise<AutosaveResult>,
  successMessage: string,
) {
  const router = useRouter()
  return useDsAutosaveForm({ submit, successMessage, onSaved: () => router.refresh() })
}
