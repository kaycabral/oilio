'use client'

import { useCallback, useRef, useState } from 'react'

const CONSTRAINT_ATTRS = ['value', 'required', 'disabled', 'min', 'max', 'minlength', 'pattern']

export function useDialogFields(): {
  ref: (node: HTMLFieldSetElement | null) => void
  isValid: boolean
  refresh: () => void
  readFormData: () => FormData
} {
  const fieldset = useRef<HTMLFieldSetElement | null>(null)
  const observer = useRef<MutationObserver | null>(null)
  const [isValid, setIsValid] = useState(false)

  const refresh = useCallback(() => {
    setIsValid(fieldset.current ? fieldsAreValid(fieldset.current) : false)
  }, [])

  const ref = useCallback(
    (node: HTMLFieldSetElement | null) => {
      observer.current?.disconnect()
      observer.current = null
      fieldset.current = node
      if (!node) return
      refresh()
      observer.current = new MutationObserver(refresh)
      observer.current.observe(node, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: CONSTRAINT_ATTRS,
      })
    },
    [refresh],
  )

  const readFormData = useCallback(() => {
    const form = fieldset.current?.form
    return form ? new FormData(form) : new FormData()
  }, [])

  return { ref, isValid, refresh, readFormData }
}

function fieldsAreValid(fieldset: HTMLFieldSetElement): boolean {
  return Array.from(fieldset.querySelectorAll('input, select, textarea')).every(
    (el) =>
      !(
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ) || el.checkValidity(),
  )
}
