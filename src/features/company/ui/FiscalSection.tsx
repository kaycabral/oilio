import {
  isCompanyUnitFiscal,
  type CompanySize,
  type TaxIdentity,
  type TaxRegime,
  type Unit,
} from '@/domain'
import { formatCnpj } from '@cbrl/br/tax-id'
import { Badge, SettingsGroup, SettingsItem } from '@cbrl/design'

const REGIME_LABELS: Record<TaxRegime, string> = {
  mei: 'MEI',
  simples_nacional: 'Simples Nacional',
  other: 'Outro',
}

const SIZE_LABELS: Record<CompanySize, string> = {
  micro: 'Microempresa',
  small: 'Pequeno porte',
  other: 'Demais',
}

export function FiscalSection({
  unit,
  taxIdentity,
}: {
  unit: Unit
  taxIdentity: TaxIdentity | null
}) {
  const fiscal = unit.fiscal
  if (!isCompanyUnitFiscal(fiscal)) return null
  const { companyProfile } = fiscal
  const legalName = taxIdentity?.kind === 'company' ? taxIdentity.legalName : null
  const tradeName = taxIdentity?.kind === 'company' ? (taxIdentity.tradeName ?? null) : null

  const rows: { label: string; value: string }[] = [
    { label: 'CNPJ', value: formatCnpj(fiscal.taxId) },
    { label: 'Razão social', value: legalName ?? '—' },
    { label: 'Nome fantasia', value: tradeName ?? '—' },
    { label: 'Regime tributário', value: REGIME_LABELS[companyProfile.taxRegime] },
    { label: 'Porte', value: SIZE_LABELS[companyProfile.companySize] },
    { label: 'Situação cadastral', value: companyProfile.registrationStatus },
  ]

  return (
    <SettingsGroup title="Identidade fiscal" action={<Badge>Unidade formalizada</Badge>}>
      {rows.map((row) => (
        <SettingsItem key={row.label} label={row.label}>
          <span className="text-muted-foreground text-sm">{row.value}</span>
        </SettingsItem>
      ))}
      <SettingsItem
        label="CNAE principal"
        description={
          companyProfile.primaryActivity.description
            ? `${companyProfile.primaryActivity.code} — ${companyProfile.primaryActivity.description}`
            : companyProfile.primaryActivity.code
        }
      />
    </SettingsGroup>
  )
}
