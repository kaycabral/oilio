'use client'

import { MultiSelect } from '@/components/MultiSelect'
import type { CatalogServiceItem, MemberOperation } from '@/domain'
import {
  memberCommissionValue,
  type CommissionKind,
  type TaxKind,
} from '@/features/team/core/member-form'
import { toRoute } from '@/shared/routes'
import {
  Button,
  Field,
  FieldDescription,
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
import { useId } from 'react'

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
      <FieldLabel htmlFor={id}>Serviços</FieldLabel>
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
      <FieldDescription>Sem serviços, ele não aparece no agendamento online.</FieldDescription>
    </Field>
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
      <FieldLegend variant="label">Comissão padrão</FieldLegend>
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
  blocksHref,
}: {
  services: CatalogServiceItem[]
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
