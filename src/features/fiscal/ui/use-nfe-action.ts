'use client'

import type { NfeActionResult } from '@/features/fiscal/adapters/nfe.actions'
import { useFiscalChanged } from '@/features/fiscal/ui/fiscal-changed'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function useNfeAction(action: (formData: FormData) => Promise<NfeActionResult>) {
  const router = useRouter()
  const notifyChanged = useFiscalChanged()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run(formData: FormData, onDone?: (result: NfeActionResult & { ok: true }) => void) {
    setError(null)
    startTransition(async () => {
      const result = await action(formData)
      router.refresh()
      if (!result.ok) {
        setError(result.error)
        return
      }
      onDone?.(result)
      notifyChanged()
      if (result.message) toast.success(result.message)
    })
  }

  return { pending, error, run }
}
