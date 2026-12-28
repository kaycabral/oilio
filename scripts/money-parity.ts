import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import {
  accrueCommissionForItem,
  computeOrderTotals,
  hasSaleItem,
  PAYMENT_METHODS,
  percentDiscountCents,
  withLineTotal,
  type OrderItem,
  type PaymentMethod,
} from '@/domain'
import { DEFAULT_SCALE_LAYOUT, matchScaleLabel } from '@/domain/utils/scale-label'

/**
 * Thousands of generated sales, priced by the app's own code and closed by the
 * database: both must agree on every cent (lines, subtotal, discount, total,
 * commissions, payments and cash), and undoing a sale must bring the cash back
 * to zero. The cases come from a seeded generator, so a failure repeats:
 * `--seed` and `--sales` override the seed and the count.
 *
 * Writes a pgTAP file and runs it with `supabase test db` against the local
 * stack (`pnpm db:start`), inside a transaction that is rolled back.
 * `--db-url` points it at another local database.
 */
const { values: options } = parseArgs({
  options: {
    seed: { type: 'string', default: '20270210' },
    sales: { type: 'string', default: '4000' },
    'db-url': { type: 'string' },
  },
})
const SALES = Number(options.sales)
const SEED = Number(options.seed)
const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'supabase/.temp/money-parity.test.sql')

let state = SEED >>> 0
function random(): number {
  state = (state + 0x6d2b79f5) >>> 0
  let t = state
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1))
const chance = (p: number) => random() < p
function pick<T>(values: readonly T[]): T {
  const value = values[int(0, values.length - 1)]
  if (value === undefined) throw new Error('nothing to pick from')
  return value
}

/** Small, everyday and large amounts, so both the cent ties and the big sums show up. */
const price = () => pick([int(1, 200), int(100, 20_000), int(10_000, 5_000_000)])
/** Up to three decimals, leaning on halves and quarters, where rounding ties live. */
const weight = () => pick([int(1, 9_999), int(1, 60) * 250, int(1, 400) * 5]) / 1000

function commissionOf(): OrderItem['commission'] {
  if (chance(0.3)) return null
  return chance(0.7)
    ? { kind: 'percentage', value: int(1, 100) }
    : { kind: 'fixed', value: int(0, 5_000) }
}

function checkDigit(body: string): number {
  const sum = [...body].reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0)
  return (10 - (sum % 10)) % 10
}

/** A line read from a scale label, through the same code the checkout uses. */
function labelled(unitPriceCents: number): Pick<OrderItem, 'quantity' | 'labelTotalCents'> | null {
  const body = `200001${String(int(1, 99_999)).padStart(6, '0')}`
  const match = matchScaleLabel(
    `${body}${checkDigit(body)}`,
    DEFAULT_SCALE_LAYOUT,
    [{ code: '000001', priceCents: unitPriceCents }],
    int(1, 3),
  )
  if (match?.labelTotalCents === undefined) return null
  return { quantity: match.quantity, labelTotalCents: match.labelTotalCents }
}

function line(index: number): OrderItem {
  const unitPriceCents = price()
  const kind = chance(0.7) ? 'product' : 'service'
  const label = kind === 'product' && chance(0.3) ? labelled(unitPriceCents) : null
  const plain = kind === 'service' ? 1 : pick([int(1, 40), weight()])
  return withLineTotal({
    id: `i${index}`,
    kind,
    refId: `${kind}-m`,
    name: 'Item',
    unitPriceCents,
    quantity: plain,
    ...label,
    commission: commissionOf(),
    ...(chance(0.2) ? { commissionMinTotalCents: int(1, 20_000) } : {}),
    attributedUserId: 'owner-m',
    coverage: chance(0.1) ? ('subscription' as const) : ('sale' as const),
  })
}

function discountOf(subtotalCents: number): { cents: number; percent: number | null } {
  if (chance(0.5)) {
    const percent = int(1, 10_000) / 100
    return { cents: percentDiscountCents(subtotalCents, percent), percent }
  }
  return { cents: chance(0.5) ? 0 : int(0, subtotalCents), percent: null }
}

type Payment = { method: PaymentMethod; amountCents: number }

function paymentsOf(totalCents: number): Payment[] {
  const methods = [...PAYMENT_METHODS].sort(() => random() - 0.5).slice(0, int(1, 3))
  let left = totalCents
  const payments = methods.flatMap((method, index): Payment[] => {
    const amountCents = index === methods.length - 1 ? left : int(0, left)
    left -= amountCents
    return amountCents > 0 ? [{ method, amountCents }] : []
  })
  return payments
}

function commissionLine(item: OrderItem) {
  const accrual = accrueCommissionForItem(item)
  if (accrual === null) return []
  return [{ id: accrual.orderItemId, total: accrual.itemTotalCents, amount: accrual.amountCents }]
}

function paidWith(items: readonly OrderItem[], totalCents: number) {
  return hasSaleItem(items)
    ? { payments: paymentsOf(totalCents), method: 'pix' }
    : { payments: [], method: null }
}

/** Half the sales leave the line totals to the database. */
function sentItems(items: readonly OrderItem[]) {
  return chance(0.5) ? items : items.map(({ totalCents: _total, ...item }) => item)
}

function sale(index: number) {
  const items = Array.from({ length: int(1, 8) }, (_, i) => line(i))
  const discount = discountOf(computeOrderTotals(items, 0).subtotalCents)
  const totals = computeOrderTotals(items, discount.cents)
  return {
    id: `sale-${index}`,
    items: sentItems(items),
    lines: items.map((item) => item.totalCents),
    subtotal: totals.subtotalCents,
    discount: discount.cents,
    percent: discount.percent,
    total: totals.totalCents,
    ...paidWith(items, totals.totalCents),
    commissions: items.flatMap(commissionLine),
    undo: chance(0.2),
  }
}

const sales = Array.from({ length: SALES }, (_, index) => sale(index))

const sql = `BEGIN;
SELECT plan(6);
INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-m', 'o@money', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-m', 'org-m', 'Org M', 'org-money', 'barbershop', 'owner-m', '{}', now(), now());
INSERT INTO public.org_billing (org_id, id, tier, status, created_at, updated_at) VALUES ('org-m', 'org-m', 'pro', 'active', now(), now())
ON CONFLICT (org_id) DO UPDATE SET tier = 'pro';
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-m', 'org-m_owner-m', 'owner-m', 'owner', 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-m', 'unit-m', 'Unit M', 'unit-m', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());

CREATE TEMP TABLE sales ON COMMIT DROP AS
SELECT s.value AS sale FROM jsonb_array_elements($sales$${JSON.stringify(sales)}$sales$::jsonb) s;
CREATE TEMP TABLE outcome (id text, problem text) ON COMMIT DROP;
GRANT SELECT ON sales TO authenticated;
GRANT SELECT, INSERT ON outcome TO authenticated;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000',
  'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', 'owner-m'))::text, true);

CREATE FUNCTION pg_temp.run_sale(s jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_id text := s ->> 'id';
  v_order public.orders;
  v_found jsonb;
BEGIN
  INSERT INTO public.orders (org_id, id, unit_id, status, discount_cents, discount_percent, subtotal_cents, total_cents, items, created_at)
  VALUES ('org-m', v_id, 'unit-m', 'open', (s ->> 'discount')::bigint, (s ->> 'percent')::numeric,
    (s ->> 'subtotal')::bigint, (s ->> 'total')::bigint, s -> 'items', now());
  PERFORM public.close_order('org-m', v_id, true, p_payment_method => s ->> 'method',
    p_payments => s -> 'payments', p_expected_total_cents => (s ->> 'total')::bigint);

  SELECT * INTO v_order FROM public.orders WHERE org_id = 'org-m' AND id = v_id;
  SELECT jsonb_agg(i.item -> 'totalCents' ORDER BY i.ord) INTO v_found
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ord);
  IF v_found <> s -> 'lines' THEN
    INSERT INTO outcome VALUES (v_id, 'lines');
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.order_item_id, 'total', c.item_total_cents,
    'amount', c.amount_cents) ORDER BY c.order_item_id), '[]'::jsonb) INTO v_found
  FROM public.commissions c WHERE c.org_id = 'org-m' AND c.order_id = v_id;
  IF v_found <> s -> 'commissions' THEN
    INSERT INTO outcome VALUES (v_id, 'commissions');
  END IF;

  IF coalesce((SELECT sum(amount_cents) FROM public.cash_movements WHERE org_id = 'org-m' AND order_id = v_id), 0)
     <> (s ->> 'total')::bigint THEN
    INSERT INTO outcome VALUES (v_id, 'cash');
  END IF;

  IF (s ->> 'undo')::boolean THEN
    PERFORM public.undo_close_order('org-m', v_id);
    IF (SELECT coalesce(sum(CASE direction WHEN 'in' THEN amount_cents ELSE -amount_cents END), 0)
        FROM public.cash_movements WHERE org_id = 'org-m' AND order_id = v_id) <> 0
       OR EXISTS (SELECT 1 FROM public.commissions WHERE org_id = 'org-m' AND order_id = v_id) THEN
      INSERT INTO outcome VALUES (v_id, 'undo');
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO outcome VALUES (v_id, 'refused: ' || SQLERRM);
END;
$$;

SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM pg_temp.run_sale(sale) FROM sales; END $$;
RESET ROLE;

SELECT is((SELECT count(*)::int FROM public.orders WHERE org_id = 'org-m'), ${SALES}, 'every generated sale is recorded');
SELECT is((SELECT string_agg(id || ' ' || problem, E'\\n' ORDER BY id) FROM (
  SELECT * FROM outcome WHERE problem LIKE 'refused%' ORDER BY id LIMIT 5) o), NULL,
  'the database accepts every total the app computes');
SELECT is((SELECT count(*)::int FROM outcome WHERE problem = 'lines'), 0, 'the line totals are the same');
SELECT is((SELECT count(*)::int FROM outcome WHERE problem = 'commissions'), 0, 'so are the commissions');
SELECT is((SELECT count(*)::int FROM outcome WHERE problem = 'cash'), 0, 'the cash book gets the total');
SELECT is((SELECT count(*)::int FROM outcome WHERE problem = 'undo'), 0, 'undoing brings the cash back to zero');
SELECT * FROM finish();
ROLLBACK;
`

mkdirSync(path.dirname(OUT), { recursive: true })
writeFileSync(OUT, sql)
console.log(`money parity: ${SALES} sales, seed ${SEED}`)
const target = options['db-url'] === undefined ? [] : ['--db-url', options['db-url']]
const args = ['exec', 'supabase', 'test', 'db', OUT, '--workdir', ROOT, ...target]
process.exit(spawnSync('pnpm', args, { cwd: ROOT, stdio: 'inherit' }).status ?? 1)
