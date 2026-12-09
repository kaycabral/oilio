import { formatAccessKey } from '@/domain'
import { must } from '@/shared/db/query'
import { seedDb } from './db'
import { daysFromNow } from './runtime'

const AM_STATE_CODE = '13'
const MANAUS_IBGE = '1302603'
const SERIES = 1

interface SeedNfceInput {
  orgId: string
  unitId: string
  taxId: string
  actorId: string
}

interface SeedDocument {
  orderId: string
  number: number
  daysAgo: number
  buyerTaxId: string | null
  cancelled: boolean
}

const DOCUMENTS: SeedDocument[] = [
  {
    orderId: 'dep-sale-nfce-authorized',
    number: 1,
    daysAgo: -1,
    buyerTaxId: '52998224725',
    cancelled: false,
  },
  { orderId: 'dep-sale-nfce-cancelled', number: 2, daysAgo: -3, buyerTaxId: null, cancelled: true },
]

function checkDigit(digits: string): string {
  let weight = 2
  let sum = 0
  for (let i = digits.length - 1; i >= 0; i--) {
    sum += Number(digits[i]) * weight
    weight = weight === 9 ? 2 : weight + 1
  }
  const rest = sum % 11
  return rest < 2 ? '0' : String(11 - rest)
}

function accessKey(taxId: string, issuedAt: Date, number: number): string {
  const body = [
    AM_STATE_CODE,
    issuedAt.toISOString().slice(2, 7).replace('-', ''),
    taxId,
    '65',
    String(SERIES).padStart(3, '0'),
    String(number).padStart(9, '0'),
    '1',
    String(10000000 + number * 7919).slice(-8),
  ].join('')
  return body + checkDigit(body)
}

function protocol(sequence: number): string {
  return `113260000${String(sequence).padStart(6, '0')}`
}

function danfeHtml(key: string, number: number, totalCents: number): string {
  const total = (totalCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>DANFE NFC-e ${number}</title>
<style>body{font:12px monospace;width:80mm;margin:0 auto;padding:8px}h1{font-size:13px;text-align:center}p{margin:4px 0}.c{text-align:center}</style></head>
<body><h1>DEPÓSITO SÃO JOSÉ</h1><p class="c">Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</p>
<p class="c"><strong>EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</strong></p>
<p>NFC-e nº ${number} Série ${SERIES}</p><p>Valor total: ${total}</p>
<p>Chave de acesso:</p><p>${formatAccessKey(key)}</p>
<p class="c">(DANFE de exemplo do seed local)</p></body></html>`
}

async function orderTotalCents(orgId: string, orderId: string): Promise<number> {
  const row = must(
    await seedDb()
      .from('orders')
      .select('total_cents')
      .eq('org_id', orgId)
      .eq('id', orderId)
      .single(),
  )
  return Number(row.total_cents)
}

export async function seedDepositoNfce(input: SeedNfceInput): Promise<void> {
  const db = seedDb()
  must(
    await db
      .from('unit_billing_holds')
      .upsert(
        { org_id: input.orgId, unit_id: input.unitId, reason: 'seed: NFC-e is a Pro feature' },
        { onConflict: 'org_id,unit_id' },
      ),
  )
  must(
    await db.rpc('nfce_store_certificate', {
      p_org_id: input.orgId,
      p_unit_id: input.unitId,
      p_pfx_base64: 'c2VlZC1jZXJ0aWZpY2F0ZQ==',
      p_password: 'seed',
      p_cnpj: input.taxId,
      p_not_after: daysFromNow(300, 0),
    }),
  )
  must(
    await db
      .from('unit_nfce_settings')
      .update({
        enabled: true,
        environment: 'homologation',
        state_registration: '053123450',
        city_ibge_code: MANAUS_IBGE,
        series: SERIES,
        next_number: DOCUMENTS.length + 1,
        csc_id: '000001',
      })
      .eq('org_id', input.orgId)
      .eq('unit_id', input.unitId),
  )

  for (const doc of DOCUMENTS) {
    const issuedAt = new Date(daysFromNow(doc.daysAgo, 10))
    const key = accessKey(input.taxId, issuedAt, doc.number)
    const totalCents = await orderTotalCents(input.orgId, doc.orderId)
    must(
      await db.from('fiscal_documents').upsert(
        {
          org_id: input.orgId,
          id: `${doc.orderId}-nfce`,
          unit_id: input.unitId,
          order_id: doc.orderId,
          environment: 'homologation',
          series: SERIES,
          number: doc.number,
          status: doc.cancelled ? 'cancelled' : 'authorized',
          access_key: key,
          buyer_tax_id: doc.buyerTaxId,
          total_cents: totalCents,
          status_code: doc.cancelled ? 135 : 100,
          status_message: doc.cancelled
            ? 'Evento registrado e vinculado a NFC-e'
            : 'Autorizado o uso da NF-e',
          protocol: protocol(doc.number),
          authorized_at: issuedAt.toISOString(),
          xml: `<nfeProc><chNFe>${key}</chNFe></nfeProc>`,
          danfe_html: danfeHtml(key, doc.number, totalCents),
          cancel_reason: doc.cancelled ? 'Cliente desistiu da compra no caixa' : null,
          cancel_protocol: doc.cancelled ? protocol(doc.number + 50) : null,
          cancelled_at: doc.cancelled
            ? new Date(issuedAt.getTime() + 15 * 60_000).toISOString()
            : null,
          created_by: input.actorId,
        },
        { onConflict: 'org_id,id' },
      ),
    )
  }
}
