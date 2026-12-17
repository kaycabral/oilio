'use client'

import { MultiSelect } from '@/components/MultiSelect'
import type { CatalogServiceItem, MemberOperation, MemberServiceCommission } from '@/domain'
import {
  commissionRuleLabel,
  memberCommissionValue,
  type CommissionKind,
  type TaxKind,
} from '@/features/team/core/member-form'
import {
  serviceCommissionKindField,
  serviceCommissionValueField,
} from '@/features/team/core/member-operation-form'
import { toRoute } from '@/shared/routes'
import {
  Button,
  Field,
  FieldDescription,
  FieldInfo,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  Input,
  SegmentedControl,
  SegmentedControlItem,
} from '@cbrl/design'
import { CalendarOff } from 'lucide-react'
import Link from 'next/link'
import { useId, useState } from 'react'

function isCommissionKind(v: string): v is CommissionKind {
  return v === 'none' || v === 'percentage' || v === 'fixed'
}

function isTaxKind(v: string): v is TaxKind {
  return v === 'none' || v === 'individual' || v === 'company'
}

export function ServicesField({
  services,
  selected,
  onChange,
}: {
  services: CatalogServiceItem[]
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
}) {
  const id = useId()
  if (services.length === 0) {
    return (
      <Field>
        <FieldLabel>Serviços</FieldLabel>
        <FieldDescription>Nenhum serviço ativo nas unidades escolhidas.</FieldDescription>
      </Field>
    )
  }
  return (
    <Field>
      <FieldLabel htmlFor={id} info="Sem serviços, ele não aparece no agendamento online.">
        Serviços
      </FieldLabel>
      <MultiSelect
        id={id}
        options={services.map((s) => ({ value: s.id, label: s.name }))}
        selected={selected}
        onSelectedChange={onChange}
        all={false}
        onAllChange={null}
        allLabel="Todos os serviços"
        placeholder="Nenhum serviço"
        countLabel={(n) =>
          n === services.length ? `Todos os serviços (${n})` : `${n} de ${services.length} serviços`
        }
      />
    </Field>
  )
}

type RuleKind = 'percentage' | 'fixed'

function isRuleKind(v: string): v is RuleKind {
  return v === 'percentage' || v === 'fixed'
}

function ServiceCommissionRow({
  service,
  own,
}: {
  service: CatalogServiceItem
  own: MemberServiceCommission | undefined
}) {
  const id = useId()
  const [kind, setKind] = useState<RuleKind>(
    own?.commission.kind ?? service.commission?.kind ?? 'percentage',
  )
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FieldLabel htmlFor={id} className="min-w-0 flex-1 font-normal">
        {service.name}
      </FieldLabel>
      <input type="hidden" name={serviceCommissionKindField(service.id)} value={kind} />
      <SegmentedControl
        value={kind}
        onValueChange={(v) => isRuleKind(v) && setKind(v)}
        aria-label={`Tipo de comissão em ${service.name}`}
      >
        <SegmentedControlItem value="percentage">%</SegmentedControlItem>
        <SegmentedControlItem value="fixed">R$</SegmentedControlItem>
      </SegmentedControl>
      <Input
        autoComplete="off"
        id={id}
        name={serviceCommissionValueField(service.id)}
        inputMode={kind === 'percentage' ? 'numeric' : 'decimal'}
        className="w-36"
        placeholder={`Serviço: ${commissionRuleLabel(service.commission)}`}
        defaultValue={memberCommissionValue(own?.commission)}
      />
    </div>
  )
}

export function ServiceCommissionsField({
  services,
  selected,
  commissions,
}: {
  services: CatalogServiceItem[]
  selected: ReadonlySet<string>
  commissions: MemberServiceCommission[]
}) {
  const chosen = services.filter((s) => selected.has(s.id))
  if (chosen.length === 0) return null
  return (
    <FieldSet>
      <FieldLegend variant="label" className="flex items-center gap-1">
        Comissão por serviço
        <FieldInfo label="Sobre a comissão por serviço">
          Em branco, vale a comissão do serviço. Preencha só onde este profissional ganha diferente,
          como o líder. Vendas já fechadas não mudam.
        </FieldInfo>
      </FieldLegend>
      {chosen.map((service) => (
        <ServiceCommissionRow
          key={service.id}
          service={service}
          own={commissions.find((c) => c.serviceId === service.id)}
        />
      ))}
    </FieldSet>
  )
}

export function CommissionField({
  kind,
  onKindChange,
  memberOperation,
}: {
  kind: CommissionKind
  onKindChange: (kind: CommissionKind) => void
  memberOperation: MemberOperation | null
}) {
  const id = useId()
  return (
    <FieldSet>
      <FieldLegend variant="label" className="flex items-center gap-1">
        Comissão padrão
        <FieldInfo label="Sobre a comissão padrão">
          Não entra no cálculo: o fechamento da venda usa a comissão por serviço ou a do próprio
          serviço.
        </FieldInfo>
      </FieldLegend>
      <input type="hidden" name="commissionKind" value={kind} />
      <SegmentedControl
        value={kind}
        onValueChange={(v) => isCommissionKind(v) && onKindChange(v)}
        aria-label="Tipo de comissão"
      >
        <SegmentedControlItem value="none">Sem comissão</SegmentedControlItem>
        <SegmentedControlItem value="percentage">%</SegmentedControlItem>
        <SegmentedControlItem value="fixed">R$</SegmentedControlItem>
      </SegmentedControl>
      {kind === 'none' ? null : (
        <Field>
          <FieldLabel htmlFor={id}>
            {kind === 'percentage' ? 'Percentual' : 'Valor por atendimento'}
          </FieldLabel>
          <Input
            autoComplete="off"
            id={id}
            name="commissionValue"
            inputMode="decimal"
            required
            placeholder={kind === 'percentage' ? '40' : '25,00'}
            defaultValue={memberCommissionValue(memberOperation?.defaultCommission)}
          />
        </Field>
      )}
    </FieldSet>
  )
}

export function TaxField({
  kind,
  onKindChange,
  memberOperation,
}: {
  kind: TaxKind
  onKindChange: (kind: TaxKind) => void
  memberOperation: MemberOperation | null
}) {
  const ids = useId()
  const identity = memberOperation?.taxIdentity
  return (
    <FieldSet>
      <FieldLegend variant="label">Dados fiscais</FieldLegend>
      <input type="hidden" name="taxKind" value={kind} />
      <SegmentedControl
        value={kind}
        onValueChange={(v) => isTaxKind(v) && onKindChange(v)}
        aria-label="Tipo de pessoa"
      >
        <SegmentedControlItem value="none">Não informar</SegmentedControlItem>
        <SegmentedControlItem value="individual">CPF</SegmentedControlItem>
        <SegmentedControlItem value="company">CNPJ</SegmentedControlItem>
      </SegmentedControl>
      {kind === 'none' ? null : (
        <Field>
          <FieldLabel htmlFor={`${ids}-tax`}>{kind === 'individual' ? 'CPF' : 'CNPJ'}</FieldLabel>
          <Input
            id={`${ids}-tax`}
            name="taxId"
            autoComplete="off"
            inputMode="numeric"
            required
            placeholder={kind === 'individual' ? '000.000.000-00' : '00.000.000/0000-00'}
            defaultValue={identity?.taxId ?? ''}
          />
        </Field>
      )}
      {kind === 'company' ? (
        <Field>
          <FieldLabel htmlFor={`${ids}-legal`}>Razão social</FieldLabel>
          <Input
            id={`${ids}-legal`}
            name="legalName"
            autoComplete="off"
            required
            defaultValue={identity?.kind === 'company' ? identity.legalName : ''}
          />
        </Field>
      ) : null}
    </FieldSet>
  )
}

export function ProfessionalFields({
  services,
  selectedServices,
  onServicesChange,
  commissionKind,
  onCommissionKindChange,
  taxKind,
  onTaxKindChange,
  memberOperation,
  serviceCommissions,
  blocksHref,
}: {
  services: CatalogServiceItem[]
  serviceCommissions: MemberServiceCommission[]
  selectedServices: ReadonlySet<string>
  onServicesChange: (next: Set<string>) => void
  commissionKind: CommissionKind
  onCommissionKindChange: (kind: CommissionKind) => void
  taxKind: TaxKind
  onTaxKindChange: (kind: TaxKind) => void
  memberOperation: MemberOperation | null
  blocksHref: string | null
}) {
  return (
    <>
      <FieldSeparator />
      <ServicesField services={services} selected={selectedServices} onChange={onServicesChange} />
      <ServiceCommissionsField
        services={services}
        selected={selectedServices}
        commissions={serviceCommissions}
      />
      <FieldSeparator />
      <CommissionField
        kind={commissionKind}
        onKindChange={onCommissionKindChange}
        memberOperation={memberOperation}
      />
      <FieldSeparator />
      <TaxField kind={taxKind} onKindChange={onTaxKindChange} memberOperation={memberOperation} />
      {blocksHref ? (
        <div>
          <Button asChild variant="outline" size="sm">
            <Link href={toRoute(blocksHref)}>
              <CalendarOff aria-hidden="true" />
              Folgas e bloqueios
            </Link>
          </Button>
        </div>
      ) : null}
    </>
  )
}
