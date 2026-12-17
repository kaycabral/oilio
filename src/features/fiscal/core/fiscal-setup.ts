import { certificateDaysLeft, type NfceSettings, type TaxRegime } from '@/domain'

export type TaxDefaults = Pick<
  NfceSettings,
  | 'defaultCfop'
  | 'defaultCsosn'
  | 'defaultPisCofinsCst'
  | 'defaultIcmsCst'
  | 'defaultIcmsRate'
  | 'defaultPisRate'
  | 'defaultCofinsRate'
  | 'defaultIbsCbsCst'
  | 'defaultIbsCbsClassification'
  | 'simplesIbsCbs'
>

export const REGIME_LABEL: Record<TaxRegime, string> = {
  mei: 'MEI',
  simples_nacional: 'Simples Nacional',
  other: 'regime normal',
}

export function isSimplesRegime(regime: TaxRegime): boolean {
  return regime === 'mei' || regime === 'simples_nacional'
}

export function taxDefaultsFor(regime: TaxRegime, internalIcmsRate: number | null): TaxDefaults {
  const common = {
    defaultCfop: '5102',
    defaultCsosn: '102',
    defaultIcmsCst: '00',
    defaultIbsCbsCst: '000',
    defaultIbsCbsClassification: '000001',
  } as const
  if (isSimplesRegime(regime)) {
    return {
      ...common,
      defaultPisCofinsCst: '49',
      defaultIcmsRate: 0,
      defaultPisRate: 0,
      defaultCofinsRate: 0,
      simplesIbsCbs: true,
    }
  }
  return {
    ...common,
    defaultPisCofinsCst: '01',
    defaultIcmsRate: internalIcmsRate ?? 0,
    defaultPisRate: 0.65,
    defaultCofinsRate: 3,
    simplesIbsCbs: false,
  }
}

export function cityKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function ibgeCodeFor(
  cities: readonly { code: string; name: string }[],
  city: string,
): string | null {
  const key = cityKey(city)
  const matches = cities.filter((c) => cityKey(c.name) === key)
  return matches.length === 1 ? (matches[0]?.code ?? null) : null
}

export type ChecklistItem = { key: string; label: string; done: boolean; hint: string }

export function nfceChecklist(settings: NfceSettings | null, now: Date): ChecklistItem[] {
  const daysLeft = certificateDaysLeft(settings?.certificateNotAfter ?? null, now)
  return [
    {
      key: 'certificate',
      label: 'Certificado digital A1',
      done: daysLeft !== null && daysLeft >= 0,
      hint:
        daysLeft !== null && daysLeft < 0
          ? 'O certificado venceu. Envie o novo.'
          : 'O arquivo .pfx que a contabilidade ou a certificadora entregou, e a senha dele.',
    },
    {
      key: 'stateRegistration',
      label: 'Inscrição Estadual',
      done: Boolean(settings?.stateRegistration),
      hint: 'Está no cadastro da empresa na SEFAZ do estado; a contabilidade sabe o número.',
    },
    {
      key: 'csc',
      label: 'CSC (código do QR Code da NFC-e)',
      done: Boolean(settings?.cscId),
      hint: 'Gerado no portal da SEFAZ do estado, com o certificado. Copie o ID e o código.',
    },
    {
      key: 'enabled',
      label: 'Emissão ativada',
      done: settings?.enabled === true,
      hint: 'Ligue "Emitir NFC-e nesta unidade" e salve.',
    },
  ]
}

export function nfceFormDefaults(
  settings: NfceSettings | null,
  regime: TaxRegime | null,
  internalIcmsRate: number | null,
): { tax: TaxDefaults; intro: string } {
  if (settings) {
    return { tax: settings, intro: 'Códigos técnicos da nota. Só mude se a contabilidade pedir.' }
  }
  const known = regime ?? 'simples_nacional'
  return {
    tax: taxDefaultsFor(known, internalIcmsRate),
    intro: `Preenchidos pelo regime da empresa na Receita (${REGIME_LABEL[known]}) e pelo endereço da unidade. Só mude se a contabilidade pedir.`,
  }
}
