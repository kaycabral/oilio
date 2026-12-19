import {
  certificateDaysLeft,
  type NfceRegistryCheck,
  type NfceSettings,
  type TaxRegime,
} from '@/domain'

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

export type ChecklistItem = {
  key: string
  label: string
  done: boolean
  hint: string
  href?: string
}

export const PRODUCTS_WITHOUT_NCM_HREF = '/catalog?kind=product&status=no-ncm'

function productsNcmItem(productsWithoutNcm: number): ChecklistItem {
  return {
    key: 'productsNcm',
    label: 'NCM nos produtos',
    done: productsWithoutNcm === 0,
    hint:
      productsWithoutNcm === 1
        ? '1 produto sem NCM não sai na nota. A contabilidade informa o código.'
        : `${productsWithoutNcm} produtos sem NCM não saem na nota. A contabilidade informa os códigos.`,
    href: PRODUCTS_WITHOUT_NCM_HREF,
  }
}

const REGISTRY_LABEL = 'Cadastro na SEFAZ'

function registryRegime(taxRegime: string): 'simples' | 'normal' {
  return /SIMPLES|SIMEI|MEI/i.test(taxRegime) ? 'simples' : 'normal'
}

export function registryItem(
  check: NfceRegistryCheck | null,
  stateRegistration: string | null,
  regime: TaxRegime | null,
): ChecklistItem | null {
  if (!check) return null
  if (check.status !== 'found') {
    if (check.status !== 'not_found') return null
    return {
      key: 'registry',
      label: REGISTRY_LABEL,
      done: false,
      hint: 'A SEFAZ do estado não achou Inscrição Estadual para este CNPJ. Sem ela não dá para emitir. Fale com a contabilidade.',
    }
  }
  const problems: string[] = []
  if (!check.enabled) {
    problems.push(
      `A Inscrição Estadual ${check.stateRegistration} não está ativa na SEFAZ. Fale com a contabilidade antes de emitir.`,
    )
  } else if (stateRegistration && stateRegistration !== check.stateRegistration) {
    problems.push(
      `A SEFAZ tem a Inscrição Estadual ${check.stateRegistration}, diferente da que está aqui. Confira com a contabilidade.`,
    )
  }
  if (check.taxRegime && regime) {
    const receita = isSimplesRegime(regime) ? 'simples' : 'normal'
    if (registryRegime(check.taxRegime) !== receita) {
      problems.push(
        `Na SEFAZ o regime é "${check.taxRegime}", mas na Receita é ${REGIME_LABEL[regime]}. Confira com a contabilidade.`,
      )
    }
  }
  return {
    key: 'registry',
    label: REGISTRY_LABEL,
    done: problems.length === 0,
    hint: problems.join(' '),
  }
}

export function nfceChecklist(
  settings: NfceSettings | null,
  now: Date,
  regime: TaxRegime | null = null,
  productsWithoutNcm = 0,
): ChecklistItem[] {
  const daysLeft = certificateDaysLeft(settings?.certificateNotAfter ?? null, now)
  const registry = registryItem(
    settings?.registryCheck ?? null,
    settings?.stateRegistration ?? null,
    regime,
  )
  const unchecked =
    settings?.registryCheck?.status === 'unsupported' ||
    settings?.registryCheck?.status === 'unavailable'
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
      hint: unchecked
        ? 'Não deu para buscar na SEFAZ deste estado. Preencha à mão: a contabilidade sabe o número.'
        : 'Está no cadastro da empresa na SEFAZ do estado; a contabilidade sabe o número.',
    },
    ...(registry ? [registry] : []),
    {
      key: 'csc',
      label: 'CSC (código do QR Code da NFC-e)',
      done: Boolean(settings?.cscId),
      hint: 'Gerado no portal da SEFAZ do estado, com o certificado. Copie o ID e o código.',
    },
    productsNcmItem(productsWithoutNcm),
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

const REGISTRY_MESSAGES: Record<NfceRegistryCheck['status'], string> = {
  found: 'Conferimos o cadastro da empresa na SEFAZ.',
  not_found: 'A SEFAZ não achou Inscrição Estadual para este CNPJ.',
  unsupported:
    'A SEFAZ deste estado não deixa consultar o cadastro; preencha a Inscrição Estadual à mão.',
  unavailable: 'Não deu para consultar a SEFAZ agora; preencha a Inscrição Estadual à mão.',
}

export function registryMessage(status: unknown): string | null {
  return status === 'found' ||
    status === 'not_found' ||
    status === 'unsupported' ||
    status === 'unavailable'
    ? REGISTRY_MESSAGES[status]
    : null
}

export const REGISTRY_REFRESH_DAYS = 7

const DAY_MS = 86_400_000

export function registryCheckDue(check: NfceRegistryCheck | null, now: Date): boolean {
  if (!check) return true
  const checkedAt = Date.parse(check.checkedAt)
  return Number.isNaN(checkedAt) || now.getTime() - checkedAt >= REGISTRY_REFRESH_DAYS * DAY_MS
}

export function registryCheckedOn(check: NfceRegistryCheck | null): string | null {
  if (check?.status !== 'found' && check?.status !== 'not_found') return null
  const checkedAt = new Date(check.checkedAt)
  if (Number.isNaN(checkedAt.getTime())) return null
  return checkedAt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  })
}
