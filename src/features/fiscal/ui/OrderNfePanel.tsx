'use client'

import { formatAccessKey, type DifalRate, type NfeDocument } from '@/domain'
import { formatCustomerTaxId, nfeMissingFields } from '@/features/customers/core/customer-profile'
import { CustomerFiscalDialog } from '@/features/customers/ui/CustomerFiscalDialog'
import type { NfeCustomer } from '@/features/fiscal/adapters/load-nfe'
import { issueNfe } from '@/features/fiscal/adapters/nfe.actions'
import {
  returnableLines,
  type ReturnableLine,
  type SoldItem,
} from '@/features/fiscal/core/nfe-return'
import { IssueAttemptFeedback } from '@/features/fiscal/ui/IssueAttemptFeedback'
import { NfeDocumentActions } from '@/features/fiscal/ui/NfeDocumentActions'
import { useNfeAction } from '@/features/fiscal/ui/use-nfe-action'
import {
  Badge,
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { useState } from 'react'

export type OrderNfeData = {
  enabled: boolean
  documents: NfeDocument[]
  customers: NfeCustomer[]
  orderCustomerId: string | null
  unitState: string | null
  difalRates: DifalRate[]
  soldItems: SoldItem[]
}

const STATUS_LABEL: Record<NfeDocument['status'], string> = {
  pending: 'Aguardando SEFAZ',
  authorized: 'Autorizada',
  rejected: 'Rejeitada',
  denied: 'Denegada',
  cancelled: 'Cancelada',
}

export function OrderNfePanel({
  orderId,
  data,
  canCharge,
  canIssue = true,
}: {
  orderId: string
  data: OrderNfeData
  canCharge: boolean
  canIssue?: boolean
}) {
  const sales = data.documents.filter((d) => d.purpose === 'sale')
  const sale =
    sales.find((d) => d.status === 'authorized') ?? sales.find((d) => d.status === 'cancelled')
  const returns = data.documents.filter(
    (d) =>
      d.purpose === 'return' &&
      (d.status === 'authorized' || d.status === 'pending' || d.status === 'cancelled'),
  )
  const attempt = data.documents.find((d) => d.status === 'rejected' || d.status === 'pending')
  const shown = [...(sale ? [sale] : []), ...returns]
  const returnable = sale ? returnableLines(data.soldItems, data.documents, sale.id) : []

  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4" aria-label="NF-e">
      <h3 className="text-ui font-medium">Nota fiscal de produto (NF-e)</h3>
      {attempt?.statusMessage && (sale || !canCharge) ? (
        <p className="text-ui text-destructive">Última tentativa: {attempt.statusMessage}</p>
      ) : null}
      {shown.map((document) => (
        <IssuedNfe
          key={document.id}
          orderId={orderId}
          document={document}
          canCharge={canCharge}
          returnable={document.purpose === 'sale' ? returnable : []}
        />
      ))}
      {!sale && !canIssue ? (
        <p className="text-ui text-muted-foreground">
          Esta venda já tem NFC-e autorizada, então não recebe NF-e.
        </p>
      ) : null}
      {!sale && canIssue && canCharge ? (
        <IssueForm
          orderId={orderId}
          customers={data.customers}
          orderCustomerId={data.orderCustomerId}
          unitState={data.unitState}
          difalRates={data.difalRates}
          lastAttempt={attempt?.statusMessage ?? null}
        />
      ) : null}
    </section>
  )
}

function IssueForm({
  orderId,
  customers,
  orderCustomerId,
  unitState,
  difalRates,
  lastAttempt,
}: {
  orderId: string
  customers: NfeCustomer[]
  orderCustomerId: string | null
  unitState: string | null
  difalRates: DifalRate[]
  lastAttempt: string | null
}) {
  const [customerId, setCustomerId] = useState(orderCustomerId ?? customers[0]?.id ?? '')
  const { pending, error, run } = useNfeAction(issueNfe)
  const customer = customers.find((c) => c.id === customerId)
  const missing = customer ? nfeMissingFields(customer.name, customer.profile) : []
  const recipientState = customer?.profile.address?.state.toUpperCase() ?? null
  const needsDifal =
    customer !== undefined &&
    missing.length === 0 &&
    customer.profile.ieIndicator === 9 &&
    recipientState !== unitState
  const stateRate = difalRates.find((rate) => rate.state === recipientState)

  return (
    <form action={(formData) => run(formData)} className="flex flex-col gap-3">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="customerId" value={customerId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="nfe-customer">Cliente</Label>
        <div className="flex flex-wrap gap-2">
          <Select
            value={customerId}
            onValueChange={(value) => {
              if (value) setCustomerId(value)
            }}
            disabled={pending}
          >
            <SelectTrigger id="nfe-customer" className="min-w-64 flex-1">
              <SelectValue placeholder="Escolha o cliente ou cadastre a empresa" />
            </SelectTrigger>
            <SelectContent>
              {customers.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {[
                    c.profile.legalName ?? c.name,
                    formatCustomerTaxId(c.profile.taxId),
                    c.id === orderCustomerId ? 'cliente da venda' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <CustomerFiscalDialog
            orderId={orderId}
            customer={null}
            triggerLabel="Outro cliente (CPF/CNPJ)"
            onSaved={setCustomerId}
          />
        </div>
      </div>
      {customer && missing.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-md border p-3">
          <p className="text-ui">
            Para emitir, faltam no cadastro de {customer.name}: {missing.join(', ')}.
          </p>
          <div>
            <CustomerFiscalDialog
              key={customer.id}
              orderId={orderId}
              customer={customer}
              triggerLabel="Completar dados"
              onSaved={setCustomerId}
            />
          </div>
        </div>
      ) : null}
      {needsDifal ? (
        <div key={recipientState} className="grid gap-3 sm:grid-cols-2">
          <p className="text-caption text-muted-foreground sm:col-span-2">
            Consumidor final de outro estado: o DIFAL usa as alíquotas de {recipientState} da tabela
            em Cadastros fiscais. Produtos com alíquota própria usam a deles; altere aqui só para
            esta nota.
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nfe-difal-rate">Alíquota interna do destino (%)</Label>
            <Input
              autoComplete="off"
              id="nfe-difal-rate"
              name="difalInternalRate"
              inputMode="decimal"
              placeholder={stateRate ? String(stateRate.internalRate) : undefined}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nfe-difal-fcp">Fundo de pobreza (%)</Label>
            <Input
              autoComplete="off"
              id="nfe-difal-fcp"
              name="difalFcpRate"
              inputMode="decimal"
              placeholder={stateRate ? String(stateRate.fcpRate) : undefined}
            />
          </div>
        </div>
      ) : null}
      <IssueAttemptFeedback error={error} lastAttempt={lastAttempt} />
      <div>
        <Button
          type="submit"
          pending={pending}
          pendingLabel="Emitindo…"
          disabled={customer === undefined || missing.length > 0}
        >
          Emitir NF-e
        </Button>
      </div>
    </form>
  )
}

function IssuedNfe({
  orderId,
  document,
  canCharge,
  returnable,
}: {
  orderId: string
  document: NfeDocument
  canCharge: boolean
  returnable: ReturnableLine[]
}) {
  return (
    <div className="flex flex-col gap-2 border-t pt-3 first-of-type:border-t-0 first-of-type:pt-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-ui font-medium">
          {document.purpose === 'return' ? 'Devolução' : 'Venda'} · {document.recipientName}
        </p>
        <Badge variant={document.status === 'authorized' ? 'success' : 'destructive'}>
          {STATUS_LABEL[document.status]}
        </Badge>
      </div>
      <dl className="text-ui grid grid-cols-[8rem_1fr] gap-1">
        <dt className="text-muted-foreground">Número</dt>
        <dd>
          {document.number} · série {document.series}
          {document.environment === 'homologation' ? ' · homologação' : ''}
          {document.contingency ? ' · contingência' : ''}
        </dd>
        <dt className="text-muted-foreground">Chave</dt>
        <dd className="text-caption font-mono break-all">
          {document.accessKey ? formatAccessKey(document.accessKey) : '—'}
        </dd>
        {document.protocol ? (
          <>
            <dt className="text-muted-foreground">Protocolo</dt>
            <dd>{document.protocol}</dd>
          </>
        ) : null}
        {document.cancelProtocol ? (
          <>
            <dt className="text-muted-foreground">Cancelamento</dt>
            <dd>Protocolo {document.cancelProtocol}</dd>
          </>
        ) : null}
        {document.corrections.length > 0 ? (
          <>
            <dt className="text-muted-foreground">Correções</dt>
            <dd>
              {document.corrections.map((c) => (
                <p key={c.sequence}>
                  {c.sequence}. {c.correction}
                  <span className="text-caption text-muted-foreground">
                    {' '}
                    · protocolo {c.protocol}
                  </span>
                </p>
              ))}
            </dd>
          </>
        ) : null}
      </dl>
      <div className="flex flex-wrap gap-2">
        {document.hasDanfe ? (
          <Button asChild variant="outline">
            <a href={`/api/nfe-documents/${document.id}/danfe`} target="_blank" rel="noopener">
              Ver DANFE
            </a>
          </Button>
        ) : null}
        {document.status === 'authorized' && canCharge ? (
          <NfeDocumentActions orderId={orderId} documentId={document.id} returnable={returnable} />
        ) : null}
      </div>
    </div>
  )
}
