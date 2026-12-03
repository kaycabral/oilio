import type { Customer } from '@/domain'
import { formatBirthDate } from '@/domain/types/customer'
import { formatBrazilPhone } from '@cbrl/br/phone'

export function CustomerDetail({ customer }: { customer: Customer }) {
  return (
    <dl className="divide-border divide-y rounded-md border">
      <Row label="Nome" value={customer.name} />
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <dt className="text-muted-foreground text-ui font-medium">WhatsApp</dt>
        <dd className="text-foreground text-ui">
          {customer.mobile ? (
            <a
              href={`https://wa.me/${customer.mobile}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {formatBrazilPhone(customer.mobile)}
            </a>
          ) : (
            '—'
          )}
        </dd>
      </div>
      <Row label="Data de nascimento" value={formatBirthDate(customer.birthDate)} />
    </dl>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <dt className="text-muted-foreground text-ui font-medium">{label}</dt>
      <dd className="text-foreground text-ui">{value}</dd>
    </div>
  )
}
