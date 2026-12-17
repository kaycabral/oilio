import { z } from 'zod'

import {
  type Address,
  type CnaeActivity,
  type CompanyProfile,
  deriveCompanySize,
  deriveTaxRegime,
} from '@/domain'

const CnaeSecundaria = z.object({
  codigo: z.union([z.number(), z.string()]).optional(),
  descricao: z.string().optional(),
})

export const BrasilApiCnpjResponse = z.object({
  cnpj: z.string().optional(),
  razao_social: z.string().optional(),
  nome_fantasia: z.string().optional(),
  descricao_situacao_cadastral: z.string().optional(),
  opcao_pelo_simples: z.boolean().nullable().optional(),
  opcao_pelo_mei: z.boolean().nullable().optional(),
  codigo_porte: z.union([z.number(), z.string()]).optional(),
  cnae_fiscal: z.union([z.number(), z.string()]).optional(),
  cnae_fiscal_descricao: z.string().optional(),
  cnaes_secundarios: z.array(CnaeSecundaria).optional(),
  natureza_juridica: z.string().optional(),
  capital_social: z.union([z.number(), z.string()]).optional(),
  data_inicio_atividade: z.string().optional(),
  cep: z.union([z.number(), z.string()]).nullable().optional(),
  uf: z.string().nullable().optional(),
  municipio: z.string().nullable().optional(),
  bairro: z.string().nullable().optional(),
  descricao_tipo_de_logradouro: z.string().nullable().optional(),
  logradouro: z.string().nullable().optional(),
  numero: z.union([z.number(), z.string()]).nullable().optional(),
  complemento: z.string().nullable().optional(),
  codigo_municipio_ibge: z.union([z.number(), z.string()]).nullable().optional(),
})
export type BrasilApiCnpjResponse = z.infer<typeof BrasilApiCnpjResponse>

export type CompanyLookup = {
  profile: CompanyProfile
  legalName: string
  tradeName: string | null
  address: Address | null
}

function toNumber(value: number | string | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value === 'string') {
    const n = Number(value)
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

function toCode(value: number | string | undefined): string {
  return value === undefined ? '' : String(value)
}

function nonEmptyOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : null
}

function text(value: number | string | null | undefined): string {
  return value === null || value === undefined ? '' : String(value).trim()
}

function streetOf(raw: BrasilApiCnpjResponse): string {
  const street = text(raw.logradouro)
  const kind = text(raw.descricao_tipo_de_logradouro)
  if (!kind || street.toUpperCase().startsWith(kind.toUpperCase())) return street
  return `${kind} ${street}`
}

export function companyLookupAddress(raw: BrasilApiCnpjResponse): Address | null {
  const state = text(raw.uf).toUpperCase()
  const city = text(raw.municipio)
  if (!/^[A-Z]{2}$/.test(state) || !city) return null
  const postalCode = text(raw.cep).replace(/\D/g, '').padStart(8, '0')
  const number = text(raw.numero)
  return {
    postalCode: postalCode === '00000000' ? '' : postalCode,
    state,
    city,
    neighborhood: text(raw.bairro),
    street: streetOf(raw),
    number: number && number.toUpperCase() !== 'S/N' ? number : null,
    complement: nonEmptyOrNull(raw.complemento),
    cityIbgeCode: /^[0-9]{7}$/.test(text(raw.codigo_municipio_ibge))
      ? text(raw.codigo_municipio_ibge)
      : null,
  }
}

export function normalizeCompanyLookup(raw: BrasilApiCnpjResponse, taxId: string): CompanyLookup {
  const optsForSimples = raw.opcao_pelo_simples === true
  const isMei = raw.opcao_pelo_mei === true

  const secondaryActivities: CnaeActivity[] = (raw.cnaes_secundarios ?? []).map((c) => ({
    code: toCode(c.codigo),
    description: c.descricao ?? '',
  }))

  const profile: CompanyProfile = {
    taxId,
    isMei,
    taxRegime: deriveTaxRegime(optsForSimples, isMei),
    primaryActivity: {
      code: toCode(raw.cnae_fiscal),
      description: raw.cnae_fiscal_descricao ?? '',
    },
    secondaryActivities,
    companySize: deriveCompanySize(toNumber(raw.codigo_porte)),
    legalNature: raw.natureza_juridica ?? '',
    registrationStatus: raw.descricao_situacao_cadastral ?? '',
    shareCapital: toNumber(raw.capital_social),
    activityStartedAt: raw.data_inicio_atividade ?? '',
  }

  return {
    profile,
    legalName: raw.razao_social ?? '',
    tradeName: nonEmptyOrNull(raw.nome_fantasia),
    address: companyLookupAddress(raw),
  }
}
