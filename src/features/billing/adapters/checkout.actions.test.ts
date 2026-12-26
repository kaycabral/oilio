import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  guardCapability: vi.fn(),
  getOrgBilling: vi.fn(),
  getUnitBilling: vi.fn(),
  resolveActiveUnit: vi.fn<() => Promise<{ units: never[]; activeUnitId: string | null }>>(() =>
    Promise.resolve({ units: [], activeUnitId: 'unit-1' }),
  ),
  stripePriceId: vi.fn(),
  customersCreate:
    vi.fn<
      (
        params: { metadata: { orgId: string }; email?: string },
        opts: { idempotencyKey: string },
      ) => Promise<{ id: string }>
    >(),
  customersSearch: vi.fn<() => Promise<{ data: Array<{ id: string }> }>>(),
  checkoutCreate: vi.fn<(arg: Record<string, unknown>) => Promise<{ url: string | null }>>(),
  portalCreate: vi.fn(),
  invoicesList: vi.fn<() => Promise<{ data: Array<{ hosted_invoice_url: string | null }> }>>(),
  requireEnv: vi.fn(() => 'https://app.oilio.test'),
}))

vi.mock('@/shared/org/membership', () => ({ guardCapability: mocks.guardCapability }))
vi.mock('@/shared/org/billing-read', () => ({
  getOrgBilling: mocks.getOrgBilling,
  getUnitBilling: mocks.getUnitBilling,
}))
vi.mock('@/shared/org/active-unit', () => ({ resolveActiveUnit: mocks.resolveActiveUnit }))
vi.mock('@/shared/billing/stripe-prices', () => ({ stripePriceId: mocks.stripePriceId }))
vi.mock('@cbrl/env', () => ({ requireEnv: mocks.requireEnv }))
vi.mock('@/shared/routes', () => ({ toRoute: (u: string) => u }))
vi.mock('@/shared/billing/stripe-client', () => ({
  getStripe: () => ({
    customers: { create: mocks.customersCreate, search: mocks.customersSearch },
    checkout: { sessions: { create: mocks.checkoutCreate } },
    invoices: { list: mocks.invoicesList },
    billingPortal: { sessions: { create: mocks.portalCreate } },
  }),
}))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
}))

import { manageBilling, payNow, startCheckout } from './checkout.actions'

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

function ownerCtx() {
  return {
    ok: true as const,
    ctx: {
      session: { uid: 'owner-1', email: 'owner@org.test' },
      membership: { orgId: 'org-1', accessKind: 'owner' as const, userId: 'owner-1' },
    },
  }
}

function billing(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { orgId: 'org-1', tier: 'free', stripeCustomerId: null, ...over }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.customersSearch.mockResolvedValue({ data: [] })
})

describe('startCheckout', () => {
  it('rejects when the billing capability is denied, gating on canManageBilling (#1377)', async () => {
    mocks.guardCapability.mockResolvedValue({ ok: false, error: 'Apenas o dono' })

    const res = await startCheckout(form({ tier: 'pro', cycle: 'monthly' }))

    expect(res).toEqual({ ok: false, error: 'Apenas o dono' })
    expect(mocks.checkoutCreate).not.toHaveBeenCalled()
    expect(mocks.guardCapability).toHaveBeenCalledWith('canManageBilling')
  })

  it('rejects an invalid tier/cycle', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())

    const res = await startCheckout(form({ tier: 'enterprise', cycle: 'monthly' }))

    expect(res).toEqual({ ok: false, error: 'Plano ou ciclo inválido' })
  })

  it('rejects when the tier has no price (Free)', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue(null)

    const res = await startCheckout(form({ tier: 'pro', cycle: 'monthly' }))

    expect(res).toEqual({ ok: false, error: 'Plano sem cobrança (Grátis não requer checkout)' })
  })

  it('lazily creates a Stripe customer when the org has none', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: null }))
    mocks.customersCreate.mockResolvedValue({ id: 'cus_new' })
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/x' })

    await expect(startCheckout(form({ tier: 'pro', cycle: 'monthly' }))).rejects.toThrow(
      'NEXT_REDIRECT:https://checkout.stripe/x',
    )

    expect(mocks.customersCreate).toHaveBeenCalledWith(
      { metadata: { orgId: 'org-1' }, email: 'owner@org.test' },
      { idempotencyKey: 'org-billing-customer:org-1' },
    )
    expect(mocks.checkoutCreate.mock.calls[0]?.[0]).toMatchObject({ customer: 'cus_new' })
  })

  it('reuses a Stripe customer found by metadata.orgId instead of creating a duplicate', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: null }))
    mocks.customersSearch.mockResolvedValue({ data: [{ id: 'cus_from_stripe' }] })
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/reuse' })

    await expect(startCheckout(form({ tier: 'pro', cycle: 'monthly' }))).rejects.toThrow(
      'NEXT_REDIRECT',
    )

    expect(mocks.customersSearch).toHaveBeenCalledWith({
      query: 'metadata["orgId"]:"org-1"',
      limit: 1,
    })
    expect(mocks.customersCreate).not.toHaveBeenCalled()
    expect(mocks.checkoutCreate.mock.calls[0]?.[0]).toMatchObject({ customer: 'cus_from_stripe' })
  })

  it('passes a per-org idempotency key when it must create (#1373 concurrency guard)', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: null }))
    mocks.customersSearch.mockResolvedValue({ data: [] })
    mocks.customersCreate.mockResolvedValue({ id: 'cus_new' })
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/new' })

    await expect(startCheckout(form({ tier: 'pro', cycle: 'monthly' }))).rejects.toThrow(
      'NEXT_REDIRECT',
    )

    const createOpts = mocks.customersCreate.mock.calls[0]?.[1]
    expect(createOpts).toEqual({ idempotencyKey: 'org-billing-customer:org-1' })
  })

  it('searches before creating (reuse-first ordering)', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: null }))
    mocks.customersSearch.mockResolvedValue({ data: [] })
    mocks.customersCreate.mockResolvedValue({ id: 'cus_new' })
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/order' })

    await expect(startCheckout(form({ tier: 'pro', cycle: 'monthly' }))).rejects.toThrow(
      'NEXT_REDIRECT',
    )

    const searchOrder = mocks.customersSearch.mock.invocationCallOrder[0] ?? Infinity
    const createOrder = mocks.customersCreate.mock.invocationCallOrder[0] ?? -Infinity
    expect(searchOrder).toBeLessThan(createOrder)
  })

  it('reuses the existing Stripe customer (idempotent, no create)', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_existing' }))
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/y' })

    await expect(startCheckout(form({ tier: 'pro', cycle: 'monthly' }))).rejects.toThrow(
      'NEXT_REDIRECT',
    )

    expect(mocks.customersCreate).not.toHaveBeenCalled()
    expect(mocks.customersSearch).not.toHaveBeenCalled()
  })

  it('creates a one-unit subscription Checkout Session for the active unit', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_annual')
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_1' }))
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/z' })

    await expect(startCheckout(form({ tier: 'pro', cycle: 'annual' }))).rejects.toThrow(
      'NEXT_REDIRECT',
    )

    expect(mocks.checkoutCreate).toHaveBeenCalledTimes(1)
    const arg = mocks.checkoutCreate.mock.calls[0]?.[0]
    expect(arg).toMatchObject({
      mode: 'subscription',
      customer: 'cus_1',
      line_items: [{ price: 'price_pro_annual', quantity: 1 }],
      allow_promotion_codes: true,
      client_reference_id: 'org-1',
      metadata: { orgId: 'org-1', unitId: 'unit-1' },
      subscription_data: { metadata: { orgId: 'org-1', unitId: 'unit-1' } },
      success_url: 'https://app.oilio.test/agenda?pagamento=1',
      cancel_url: 'https://app.oilio.test/agenda#settings/billing',
    })
    expect(arg).not.toHaveProperty('payment_method_types')
  })

  it('refuses without an active unit', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.resolveActiveUnit.mockResolvedValueOnce({ units: [], activeUnitId: null })

    const res = await startCheckout(form({ tier: 'pro', cycle: 'monthly' }))

    expect(res).toEqual({ ok: false, error: 'Escolha a unidade antes de assinar.' })
    expect(mocks.checkoutCreate).not.toHaveBeenCalled()
  })

  it('returns an error when Stripe yields no session url', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_1' }))
    mocks.checkoutCreate.mockResolvedValue({ url: null })

    const res = await startCheckout(form({ tier: 'pro', cycle: 'monthly' }))

    expect(res).toEqual({ ok: false, error: 'Falha ao iniciar o checkout' })
  })
})

describe('payNow', () => {
  it('is gated on canManageBilling', async () => {
    mocks.guardCapability.mockResolvedValue({ ok: false, error: 'Apenas o dono' })

    expect(await payNow()).toEqual({ ok: false, error: 'Apenas o dono' })
    expect(mocks.getUnitBilling).not.toHaveBeenCalled()
  })

  it('sends a past-due subscription of the active unit to its open invoice on Stripe', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_1' }))
    mocks.getUnitBilling.mockResolvedValue({ status: 'past_due', stripeSubscriptionId: 'sub_1' })
    mocks.invoicesList.mockResolvedValue({
      data: [{ hosted_invoice_url: 'https://invoice.stripe/i' }],
    })

    await expect(payNow()).rejects.toThrow('NEXT_REDIRECT:https://invoice.stripe/i')
    expect(mocks.invoicesList).toHaveBeenCalledWith({
      customer: 'cus_1',
      subscription: 'sub_1',
      status: 'open',
      limit: 1,
    })
    expect(mocks.getUnitBilling).toHaveBeenCalledWith('org-1', 'unit-1')
    expect(mocks.checkoutCreate).not.toHaveBeenCalled()
  })

  it('never opens a second subscription: a live one without an open invoice goes to the portal', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_1' }))
    mocks.getUnitBilling.mockResolvedValue({ status: 'past_due', stripeSubscriptionId: 'sub_1' })
    mocks.invoicesList.mockResolvedValue({ data: [] })
    mocks.portalCreate.mockResolvedValue({ url: 'https://portal.stripe/p' })

    await expect(payNow()).rejects.toThrow('NEXT_REDIRECT:https://portal.stripe/p')
    expect(mocks.checkoutCreate).not.toHaveBeenCalled()
  })

  it('opens a Pro checkout for an unpaid unit without a subscription', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_1' }))
    mocks.getUnitBilling.mockResolvedValue({ status: 'incomplete', stripeSubscriptionId: null })
    mocks.stripePriceId.mockReturnValue('price_pro_monthly')
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/n' })

    await expect(payNow()).rejects.toThrow('NEXT_REDIRECT:https://checkout.stripe/n')
    expect(mocks.stripePriceId).toHaveBeenCalledWith('pro', 'monthly')
  })

  it('opens a Pro checkout at the last cycle when the subscription ended', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_1' }))
    mocks.getUnitBilling.mockResolvedValue({
      status: 'canceled',
      stripeSubscriptionId: 'sub_old',
      billingCycle: 'annual',
    })
    mocks.invoicesList.mockResolvedValue({ data: [] })
    mocks.stripePriceId.mockReturnValue('price_pro_annual')
    mocks.checkoutCreate.mockResolvedValue({ url: 'https://checkout.stripe/x' })

    await expect(payNow()).rejects.toThrow('NEXT_REDIRECT:https://checkout.stripe/x')
    expect(mocks.stripePriceId).toHaveBeenCalledWith('pro', 'annual')
    expect(mocks.checkoutCreate.mock.calls[0]?.[0]).not.toHaveProperty('payment_method_types')
  })
})

describe('manageBilling', () => {
  it('rejects when the billing capability is denied, gating on canManageBilling (#1377)', async () => {
    mocks.guardCapability.mockResolvedValue({ ok: false, error: 'Apenas o dono' })

    const res = await manageBilling()

    expect(res).toEqual({ ok: false, error: 'Apenas o dono' })
    expect(mocks.portalCreate).not.toHaveBeenCalled()
    expect(mocks.guardCapability).toHaveBeenCalledWith('canManageBilling')
  })

  it('rejects when there is no subscription to manage', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: null }))

    const res = await manageBilling()

    expect(res).toEqual({
      ok: false,
      error: 'Nenhuma assinatura para gerenciar. Assine um plano primeiro.',
    })
    expect(mocks.portalCreate).not.toHaveBeenCalled()
  })

  it('opens the customer portal and redirects to its url', async () => {
    mocks.guardCapability.mockResolvedValue(ownerCtx())
    mocks.getOrgBilling.mockResolvedValue(billing({ stripeCustomerId: 'cus_1' }))
    mocks.portalCreate.mockResolvedValue({ url: 'https://portal.stripe/p' })

    await expect(manageBilling()).rejects.toThrow('NEXT_REDIRECT:https://portal.stripe/p')

    expect(mocks.portalCreate).toHaveBeenCalledWith({
      customer: 'cus_1',
      return_url: 'https://app.oilio.test/agenda#settings/billing',
    })
  })
})
