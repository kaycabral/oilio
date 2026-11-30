'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from 'react'
import { toast } from 'sonner'

type SaveResult = { ok: true } | { ok: false; error: string }

function snapshot(form: HTMLFormElement): string {
  return JSON.stringify(Array.from(new FormData(form).entries()))
}

export function useAutosaveForm(
  submit: (formData: FormData) => Promise<SaveResult>,
  successMessage: string,
) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const saved = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    const timer = setTimeout(() => {
      if (formRef.current && saved.current === null) saved.current = snapshot(formRef.current)
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  function save() {
    const form = formRef.current
    if (!form) return
    if (!form.checkValidity()) {
      form.reset()
      return
    }
    const current = snapshot(form)
    const previous = saved.current
    if (previous === null) {
      saved.current = current
      return
    }
    if (current === previous) return
    saved.current = current
    startTransition(async () => {
      const res = await submit(new FormData(form))
      if (!res.ok) {
        saved.current = previous
        setError(res.error)
        return
      }
      setError(null)
      toast.success(successMessage)
      router.refresh()
    })
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    const target = event.target
    if (event.key === 'Enter' && target instanceof HTMLInputElement) {
      event.preventDefault()
      target.blur()
    }
    if (
      event.key === 'Escape' &&
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
      target.value !== target.defaultValue
    ) {
      event.preventDefault()
      event.stopPropagation()
      target.value = target.defaultValue
    }
  }

  return {
    error,
    pending,
    saveSoon: () => setTimeout(save, 0),
    formProps: {
      ref: formRef,
      onBlur: save,
      onKeyDown,
      onSubmit: (event: { preventDefault: () => void }) => {
        event.preventDefault()
        save()
      },
    },
  }
}
