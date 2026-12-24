export type InboundKind = 'summary' | 'full'
export type InboundSituation = 'authorized' | 'denied' | 'cancelled'
export type InboundManifestStatus = 'none' | 'pending' | 'registered' | 'rejected'

export type InboundItem = {
  line: number
  supplierCode: string
  description: string
  gtin: string | null
  ncm: string | null
  cest: string | null
  cfop: string | null
  unit: string
  quantity: number
  unitValue: number
  totalCents: number
}

export type InboundDocument = {
  id: string
  accessKey: string
  kind: InboundKind
  issuerCnpj: string | null
  issuerName: string
  issuedAt: string | null
  totalCents: number
  situation: InboundSituation
  manifestStatus: InboundManifestStatus
  manifestRegisteredAt: string | null
  manifestMessage: string | null
  items: InboundItem[]
}

export type InboundSyncState = {
  nextAllowedAt: string | null
  lastSyncedAt: string | null
  lastCode: number | null
  lastMessage: string | null
  running: boolean
}

export type InboundStatusBadge = {
  label: string
  tone: 'neutral' | 'pending' | 'success' | 'danger'
}

export function inboundStatus(document: InboundDocument): InboundStatusBadge {
  if (document.situation === 'cancelled') return { label: 'Cancelada', tone: 'danger' }
  if (document.situation === 'denied') return { label: 'Denegada', tone: 'danger' }
  if (document.kind === 'full') return { label: 'XML completo', tone: 'success' }
  switch (document.manifestStatus) {
    case 'pending':
      return { label: 'Registrando ciência', tone: 'pending' }
    case 'registered':
      return { label: 'Ciência registrada · aguardando XML', tone: 'pending' }
    case 'rejected':
      return { label: 'Ciência recusada', tone: 'danger' }
    case 'none':
      return { label: 'Resumo', tone: 'neutral' }
  }
}

export function syncWaitMs(state: InboundSyncState | null, now: Date): number {
  if (!state?.nextAllowedAt) return 0
  return Math.max(0, new Date(state.nextAllowedAt).getTime() - now.getTime())
}

export function formatWait(ms: number): string {
  const minutes = Math.ceil(ms / 60_000)
  if (minutes <= 1) return 'menos de 1 min'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

const ERRORS: Record<string, string> = {
  not_allowed: 'Só o dono ou um gerente pode fazer isso.',
  inbound_nfe_disabled: 'O download de notas de compra está desligado nesta unidade.',
  unit_fiscal_incomplete: 'Complete o CNPJ e o endereço da unidade.',
  certificate_missing: 'Envie o certificado digital da unidade.',
  certificate_invalid: 'O certificado digital da unidade é inválido.',
  sefaz_unavailable: 'A SEFAZ não respondeu. Tente de novo mais tarde.',
  service_unavailable: 'O emissor de notas está indisponível. Tente de novo mais tarde.',
  timeout: 'A SEFAZ demorou para responder. Confira a lista em instantes.',
  running: 'Já existe uma sincronização em andamento.',
  disabled: 'O download de notas de compra está desligado nesta unidade.',
  wait: 'A SEFAZ só permite uma nova consulta depois de 1 hora.',
}

export function inboundErrorMessage(code: string | undefined): string {
  return (code && ERRORS[code]) ?? 'Não foi possível concluir. Tente de novo.'
}

export function syncSummary(documents: number): string {
  if (documents === 0) return 'Nenhuma nota nova.'
  return documents === 1 ? '1 documento recebido.' : `${documents} documentos recebidos.`
}
