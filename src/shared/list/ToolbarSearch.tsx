'use client'

import { SearchInput } from '@cbrl/design'
import { useEffect, useState } from 'react'

export type ToolbarSearchProps = {
  value: string
  onSearch: (value: string) => void
  placeholder: string
}

export function ToolbarSearch({ value, onSearch, placeholder }: ToolbarSearchProps) {
  const [draft, setDraft] = useState(value)
  useEffect(() => {
    setDraft(value)
  }, [value])

  return (
    <form
      role="search"
      className="w-full sm:w-64"
      onSubmit={(event) => {
        event.preventDefault()
        onSearch(draft.trim())
      }}
    >
      <SearchInput
        value={draft}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => {
          const next = event.target.value
          setDraft(next)
          if (next === '' && value !== '') onSearch('')
        }}
      />
    </form>
  )
}
