'use client'

import { startTransition, useActionState, type FormEvent } from 'react'

export function useKeptFormAction<S>(
  submit: (formData: FormData) => Promise<S>,
  initial: Awaited<S>,
) {
  const [state, action, pending] = useActionState(
    (_: Awaited<S>, formData: FormData) => submit(formData),
    initial,
  )

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const { nativeEvent } = event
    const submitter = nativeEvent instanceof SubmitEvent ? nativeEvent.submitter : null
    const formData = new FormData(event.currentTarget, submitter)
    startTransition(() => action(formData))
  }

  return { state, pending, formProps: { action, onSubmit } }
}
