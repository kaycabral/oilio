import { handleStripeEvent } from '@/features/billing/adapters/stripe-webhook'
import { getStripe } from '@/shared/billing/stripe-client'
import type { OilioClient } from '@/shared/db/client'
import { isUniqueViolation } from '@/shared/db/errors'
import { serviceDb } from '@/shared/db/service'
import { requireEnv } from '@cbrl/env'
import { logger, withRequestContext } from '@cbrl/log'
import { NextResponse } from 'next/server'

async function reserveEvent(db: OilioClient, eventId: string): Promise<boolean> {
  const { error } = await db.from('stripe_webhook_events').insert({ event_id: eventId })
  if (!error) return true
  if (isUniqueViolation(error)) return false
  throw error
}

async function releaseEvent(db: OilioClient, eventId: string): Promise<void> {
  await db.from('stripe_webhook_events').delete().eq('event_id', eventId)
}

async function postHandler(request: Request): Promise<Response> {
  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature' }, { status: 400 })
  }

  const rawBody = await request.text()

  const stripe = getStripe()
  let event
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, requireEnv('STRIPE_WEBHOOK_SECRET'))
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  const db = serviceDb()
  const fresh = await reserveEvent(db, event.id)
  if (!fresh) return NextResponse.json({ received: true, duplicate: true })

  try {
    await handleStripeEvent(event, {
      db,
      retrieveSubscription: (id) => stripe.subscriptions.retrieve(id),
    })
  } catch (err) {
    await releaseEvent(db, event.id)
    logger.error('handle failed', {
      scope: 'stripe-webhook',
      eventType: event.type,
      eventId: event.id,
      err,
    })
    return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}

export const POST = withRequestContext(postHandler)
