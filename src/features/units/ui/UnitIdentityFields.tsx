'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { isValidUnitSlug, SLUG_HTML_PATTERN, slugifyUnitName, type Unit } from '@/domain'
import { checkUnitSlugAvailability } from '@/features/units/adapters/units.actions'
import { useOrg } from '@/shared/org/org-context'
import {
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@cbrl/design'
import { Check, Loader2, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

export type SlugState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'available' }
  | { kind: 'taken' }
  | { kind: 'invalid' }
  | { kind: 'error'; message: string }

export function slugBlocksSubmit(state: SlugState): boolean {
  return state.kind === 'taken' || state.kind === 'invalid'
}

export function useUnitSlugField(unit: Unit | undefined, name: string) {
  const [slug, setSlug] = useState(unit?.slug ?? '')
  const [slugTouched, setSlugTouched] = useState(false)
  const [slugState, setSlugState] = useState<SlugState>({ kind: 'idle' })

  useEffect(() => {
    if (slugTouched) return
    setSlug(slugifyUnitName(name))
  }, [name, slugTouched])

  useEffect(() => {
    const candidate = slug.trim().toLowerCase()
    if (candidate.length === 0) {
      setSlugState({ kind: 'idle' })
      return
    }
    if (candidate === unit?.slug) {
      setSlugState({ kind: 'available' })
      return
    }
    if (!isValidUnitSlug(candidate)) {
      setSlugState({ kind: 'invalid' })
      return
    }
    setSlugState({ kind: 'checking' })
    let cancelled = false
    const handle = setTimeout(() => {
      void (async () => {
        try {
          const res = await checkUnitSlugAvailability(candidate, unit?.id ?? null)
          if (cancelled) return
          if (!res.ok) {
            setSlugState({ kind: 'error', message: res.error })
            return
          }
          if (res.available) setSlugState({ kind: 'available' })
          else if (res.reason === 'taken') setSlugState({ kind: 'taken' })
          else setSlugState({ kind: 'invalid' })
        } catch {
          if (cancelled) return
          setSlugState({ kind: 'error', message: 'Não foi possível verificar. Tente de novo.' })
        }
      })()
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(handle)
    }
  }, [slug, unit?.id, unit?.slug])

  return {
    slug,
    slugState,
    onSlugChange: (value: string) => {
      setSlug(value.toLowerCase())
      setSlugTouched(true)
    },
  }
}

export function UnitIdentityFields({
  unit,
  defaultName,
  onSlugStateChange,
}: {
  unit?: Unit
  defaultName?: string
  onSlugStateChange?: (state: SlugState) => void
}) {
  const uid = useId()
  const [name, setName] = useState(unit?.name ?? defaultName ?? '')
  const { slug, slugState, onSlugChange } = useUnitSlugField(unit, name)

  useEffect(() => {
    onSlugStateChange?.(slugState)
  }, [slugState, onSlugStateChange])

  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${uid}-unit-name`} required>
          Nome
        </FieldLabel>
        <Input
          autoComplete="off"
          id={`${uid}-unit-name`}
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={2}
        />
      </Field>
      <UnitSlugField slug={slug} slugState={slugState} onSlugChange={onSlugChange} />
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor={`${uid}-unit-mobile`} required>
            WhatsApp
          </FieldLabel>
          <PhoneInput
            autoComplete="off"
            id={`${uid}-unit-mobile`}
            name="mobile"
            defaultValue={unit?.mobile ?? ''}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-unit-email`}>Email</FieldLabel>
          <Input
            autoComplete="off"
            id={`${uid}-unit-email`}
            name="email"
            type="email"
            defaultValue={unit?.email ?? ''}
            placeholder="contato@unidade.com"
          />
        </Field>
      </div>
    </>
  )
}

export function UnitSlugField({
  slug,
  slugState,
  onSlugChange,
}: {
  slug: string
  slugState: SlugState
  onSlugChange: (value: string) => void
}) {
  const uid = useId()
  const { org } = useOrg()
  const slugHint = slugStateToHint(slugState)
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const previewSlug = slug.trim().toLowerCase() || 'sua-unidade'
  return (
    <Field>
      <FieldLabel htmlFor={`${uid}-unit-slug`} required>
        Nome de usuário
      </FieldLabel>
      <InputGroup>
        <InputGroupAddon align="inline-start" aria-hidden>
          @
        </InputGroupAddon>
        <InputGroupInput
          autoComplete="off"
          id={`${uid}-unit-slug`}
          name="slug"
          value={slug}
          onChange={(e) => onSlugChange(e.target.value)}
          placeholder="filial-centro"
          minLength={3}
          maxLength={64}
          pattern={SLUG_HTML_PATTERN}
          required
          aria-invalid={slugState.kind === 'taken' || slugState.kind === 'invalid'}
        />
        <InputGroupAddon>{renderSlugIcon(slugState.kind)}</InputGroupAddon>
      </InputGroup>
      <FieldDescription className="truncate font-mono text-xs">
        {origin}/{org.slug}/{previewSlug}
      </FieldDescription>
      {slugState.kind !== 'available' ? (
        <FieldDescription className={slugHint.tone === 'error' ? 'text-destructive' : undefined}>
          {slugHint.text}
        </FieldDescription>
      ) : null}
    </Field>
  )
}

function renderSlugIcon(kind: SlugState['kind']) {
  switch (kind) {
    case 'available':
      return (
        <>
          <Check className="text-success" aria-hidden />
          <span className="sr-only">Nome de usuário disponível</span>
        </>
      )
    case 'checking':
      return <Loader2 className="text-muted-foreground animate-spin" aria-hidden />
    case 'taken':
    case 'invalid':
    case 'error':
      return <X className="text-destructive" aria-hidden />
    case 'idle':
      return null
  }
}

function slugStateToHint(state: SlugState): { text: string; tone: 'neutral' | 'ok' | 'error' } {
  switch (state.kind) {
    case 'idle':
      return {
        text: 'Como o @ de uma rede social: identifica a unidade no link público.',
        tone: 'neutral',
      }
    case 'checking':
      return { text: 'Verificando disponibilidade…', tone: 'neutral' }
    case 'available':
      return { text: 'Disponível.', tone: 'ok' }
    case 'taken':
      return { text: 'Este @ já está em uso por outra unidade desta empresa.', tone: 'error' }
    case 'invalid':
      return {
        text: '@ inválido — 3–64 caracteres, letras minúsculas, números e hífens. Evite nomes reservados.',
        tone: 'error',
      }
    case 'error':
      return { text: state.message, tone: 'error' }
  }
}
