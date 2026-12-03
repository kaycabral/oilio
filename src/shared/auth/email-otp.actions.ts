'use server'

import { sessionUserFromSupabaseUser } from '@/shared/auth/session-user'
import { upsertUser } from '@/shared/auth/upsert-user'
import { logger } from '@cbrl/log'
import { safeNext } from '@cbrl/next'
import { createSupabaseServerClient } from '@cbrl/supabase/server'
import { headers } from 'next/headers'
import { z } from 'zod'

export type EmailOtpResult = { ok: true } | { ok: false; error: string }

const emailSchema = z.string().trim().toLowerCase().email().max(254)
const codeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/)

const GENERIC_ERROR = 'Não foi possível continuar. Tente novamente.'

export async function sendEmailOtpAction(
  rawEmail: string,
  next = '/dashboard',
): Promise<EmailOtpResult> {
  const email = emailSchema.safeParse(rawEmail)
  if (!email.success) return { ok: false, error: 'Informe um e-mail válido.' }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { ok: false, error: GENERIC_ERROR }
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { shouldCreateUser: true, emailRedirectTo: await callbackUrl(next) },
  })
  if (error) {
    logger.warn('email otp send failed', { scope: 'auth', error: error.code ?? error.name })
    if (error.status === 429)
      return { ok: false, error: 'Aguarde um pouco antes de pedir outro código.' }
    return { ok: false, error: GENERIC_ERROR }
  }
  return { ok: true }
}

async function callbackUrl(next: string): Promise<string | undefined> {
  const origin = (await headers()).get('origin')
  if (!origin) return undefined
  const url = new URL('/auth/callback', origin)
  url.searchParams.set('next', safeNext(next, '/dashboard'))
  return url.toString()
}

export async function verifyEmailOtpAction(
  rawEmail: string,
  rawCode: string,
): Promise<EmailOtpResult> {
  const email = emailSchema.safeParse(rawEmail)
  const code = codeSchema.safeParse(rawCode)
  if (!email.success || !code.success) return { ok: false, error: 'Código inválido.' }
  const supabase = await createSupabaseServerClient()
  if (!supabase) return { ok: false, error: GENERIC_ERROR }
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.data,
    token: code.data,
    type: 'email',
  })
  if (error || !data.user) {
    logger.warn('email otp verify failed', { scope: 'auth', error: error?.code ?? 'no_user' })
    return { ok: false, error: 'Código inválido ou expirado.' }
  }
  await upsertUser(sessionUserFromSupabaseUser(data.user))
  return { ok: true }
}
