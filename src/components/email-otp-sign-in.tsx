'use client'

import { AUTH_EMAIL_INPUT_ID } from '@/components/auth-brand'
import { sendEmailOtpAction, verifyEmailOtpAction } from '@/shared/auth/email-otp.actions'
import { Button, Field, FieldError, Input } from '@cbrl/design'
import { useState, useTransition, type FormEvent, type ReactNode } from 'react'

export type EmailOtpSignInProps = {
  next: string
  leading?: ReactNode
}

const linkClass = 'text-foreground underline underline-offset-4 disabled:opacity-50'

export function EmailOtpSignIn({ next, leading }: EmailOtpSignInProps) {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function send(event?: FormEvent): void {
    event?.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await sendEmailOtpAction(email, next)
      if (!result.ok) return setError(result.error)
      setCode('')
      setStep('code')
    })
  }

  function verify(event: FormEvent): void {
    event.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await verifyEmailOtpAction(email, code)
      if (!result.ok) return setError(result.error)
      window.location.replace(next)
    })
  }

  if (step === 'email') {
    return (
      <div className="flex flex-col gap-3">
        {leading}
        <form className="flex flex-col gap-3" onSubmit={send} noValidate>
          <Field data-invalid={error ? true : undefined}>
            <Input
              id={AUTH_EMAIL_INPUT_ID}
              aria-label="E-mail"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="Digite seu e-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error ? true : undefined}
              required
            />
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
          <Button
            type="submit"
            className="w-full"
            disabled={!email.trim()}
            pending={pending}
            pendingLabel="Enviando…"
          >
            Continuar com e-mail
          </Button>
        </form>
      </div>
    )
  }

  return (
    <form className="text-ui flex flex-col gap-5 text-center" onSubmit={verify} noValidate>
      <p className="text-muted-foreground">
        Para continuar, clique no link enviado para
        <br />
        <span className="text-foreground font-medium">{email}</span>
        <br />
        ou insira o código do e-mail aqui.
      </p>
      <p className="text-muted-foreground">
        Não recebeu o e-mail?{' '}
        <button type="button" className={linkClass} disabled={pending} onClick={() => send()}>
          Tente enviar novamente
        </button>
        .
        <br />
        E-mail errado?{' '}
        <button type="button" className={linkClass} onClick={() => setStep('email')}>
          Alterar endereço de e-mail
        </button>
      </p>
      <div className="flex flex-col gap-3">
        <Field data-invalid={error ? true : undefined}>
          <Input
            aria-label="Código"
            className="text-center tracking-widest placeholder:tracking-normal"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="Informe o código"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            aria-invalid={error ? true : undefined}
          />
          {error ? <FieldError>{error}</FieldError> : null}
        </Field>
        <Button
          type="submit"
          className="w-full"
          disabled={code.length !== 6}
          pending={pending}
          pendingLabel="Verificando…"
        >
          Verificar código
        </Button>
      </div>
    </form>
  )
}
