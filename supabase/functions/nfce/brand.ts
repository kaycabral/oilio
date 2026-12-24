import type { DanfeOptions } from '@cbrl/dfe'
import type { SupabaseClient } from '@supabase/supabase-js'

const OILIO_LOGO =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9Ii0xMCAtMTAgMTE4MCA0NDEiPjxnIGZpbGw9IiMwMDAiPjxjaXJjbGUgY3g9IjE0NC4wMCIgY3k9IjE0NC4wMCIgcj0iMTkuMzIiLz48Y2lyY2xlIGN4PSIxNDQuMDAiIGN5PSI5NC4zMiIgcj0iMTMuNTIiLz48Y2lyY2xlIGN4PSIxODcuMDIiIGN5PSIxMTkuMTYiIHI9IjEzLjUyIi8+PGNpcmNsZSBjeD0iMTg3LjAyIiBjeT0iMTY4Ljg0IiByPSIxMy41MiIvPjxjaXJjbGUgY3g9IjE0NC4wMCIgY3k9IjE5My42OCIgcj0iMTMuNTIiLz48Y2lyY2xlIGN4PSIxMDAuOTgiIGN5PSIxNjguODQiIHI9IjEzLjUyIi8+PGNpcmNsZSBjeD0iMTAwLjk4IiBjeT0iMTE5LjE2IiByPSIxMy41MiIvPjxjaXJjbGUgY3g9IjE0NC4wMCIgY3k9IjQ4LjMyIiByPSI5LjAyIi8+PGNpcmNsZSBjeD0iMTkxLjg0IiBjeT0iNjEuMTQiIHI9IjkuMDIiLz48Y2lyY2xlIGN4PSIyMjYuODYiIGN5PSI5Ni4xNiIgcj0iOS4wMiIvPjxjaXJjbGUgY3g9IjIzOS42OCIgY3k9IjE0NC4wMCIgcj0iOS4wMiIvPjxjaXJjbGUgY3g9IjIyNi44NiIgY3k9IjE5MS44NCIgcj0iOS4wMiIvPjxjaXJjbGUgY3g9IjE5MS44NCIgY3k9IjIyNi44NiIgcj0iOS4wMiIvPjxjaXJjbGUgY3g9IjE0NC4wMCIgY3k9IjIzOS42OCIgcj0iOS4wMiIvPjxjaXJjbGUgY3g9Ijk2LjE2IiBjeT0iMjI2Ljg2IiByPSI5LjAyIi8+PGNpcmNsZSBjeD0iNjEuMTQiIGN5PSIxOTEuODQiIHI9IjkuMDIiLz48Y2lyY2xlIGN4PSI0OC4zMiIgY3k9IjE0NC4wMCIgcj0iOS4wMiIvPjxjaXJjbGUgY3g9IjYxLjE0IiBjeT0iOTYuMTYiIHI9IjkuMDIiLz48Y2lyY2xlIGN4PSI5Ni4xNiIgY3k9IjYxLjE0IiByPSI5LjAyIi8+PGNpcmNsZSBjeD0iMTQ0LjAwIiBjeT0iNC4xNiIgcj0iNS41NCIvPjxjaXJjbGUgY3g9IjIxMy45MiIgY3k9IjIyLjkwIiByPSI1LjU0Ii8+PGNpcmNsZSBjeD0iMjY1LjEwIiBjeT0iNzQuMDgiIHI9IjUuNTQiLz48Y2lyY2xlIGN4PSIyODMuODQiIGN5PSIxNDQuMDAiIHI9IjUuNTQiLz48Y2lyY2xlIGN4PSIyNjUuMTAiIGN5PSIyMTMuOTIiIHI9IjUuNTQiLz48Y2lyY2xlIGN4PSIyMTMuOTIiIGN5PSIyNjUuMTAiIHI9IjUuNTQiLz48Y2lyY2xlIGN4PSIxNDQuMDAiIGN5PSIyODMuODQiIHI9IjUuNTQiLz48Y2lyY2xlIGN4PSI3NC4wOCIgY3k9IjI2NS4xMCIgcj0iNS41NCIvPjxjaXJjbGUgY3g9IjIyLjkwIiBjeT0iMjEzLjkyIiByPSI1LjU0Ii8+PGNpcmNsZSBjeD0iNC4xNiIgY3k9IjE0NC4wMCIgcj0iNS41NCIvPjxjaXJjbGUgY3g9IjIyLjkwIiBjeT0iNzQuMDgiIHI9IjUuNTQiLz48Y2lyY2xlIGN4PSI3NC4wOCIgY3k9IjIyLjkwIiByPSI1LjU0Ii8+PGNpcmNsZSBjeD0iMTQ0LjAwIiBjeT0iMzI0LjMyIiByPSIxMC45NSIvPjxjaXJjbGUgY3g9IjE0NC4wMCIgY3k9IjM2MS4xMiIgcj0iNy45OCIvPjxjaXJjbGUgY3g9IjE0NC4wMCIgY3k9IjM5Mi40MCIgcj0iNS40MCIvPjxjaXJjbGUgY3g9IjE0NC4wMCIgY3k9IjQxOC4xNiIgcj0iMy42MSIvPjwvZz48dGV4dCB4PSIzMzAiIHk9IjMzMCIgZm9udC1mYW1pbHk9IkhlbHZldGljYSxBcmlhbCxzYW5zLXNlcmlmIiBmb250LXdlaWdodD0iNzAwIiBmb250LXNpemU9IjMzMCIgbGV0dGVyLXNwYWNpbmc9Ii0xMiIgZmlsbD0iIzAwMCI+T2lsaW88L3RleHQ+PC9zdmc+'
const CBRL_LOGO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAYAAAACrAQAAAABHoHZTAAADZ0lEQVR42u1aO27cMBB9pASvCgOr0l14BJcpjERH8RFygzCpUvoIPopcOceQAxdbyoGL3UDSpKD+nNGunI29CSTA8Jri45sPOXzkWhHmPRqvDSArdEwEgMT4RehwJ/R/sDzgKeH77wxvQhnz/SkSbC7mRimcCyhOMtMLYAEsgAWwABbAAjg5wINKZgGeDO5sLU5IqU4FkVKKA8QAvtXi5Afw1L7+6mkcDQA7ANjVKs3UP61yK40H+A4AuEELfqwNcl0fPYBz+BkAsAGA0r386X5VQz1H1Ogq2ratH4mIGpUdVG0Lke6EWD8cWWsdF9aN37zpXGMAmd9cTCaOSXIpik0NEDet7ARDxbWnEwDW3mwCsOFMzScA7GDb3udoBGDNLY654izHXMkA/iBHMqDaa0U8BAju2f1OxwelWg8iflCUcgBY07bJdUBpb24ElMMwJn3CKq3br3A1SOA6HTFkAAILvK8Xaoqgm0wrYIBvGM7rdwDOPIeDdAhImwClKABcALgczT6f4bpruB5PEg9g/SyF+6q3Yhql+a2JmeNqH0M4J9OVMPOqKYZo7h4XS1cMHECKBk0xmHGrOfY+nUyu4hFAXHD2mCZ5g0XHdDp/DfmjjsOQzgGE/5ZIzF7AoE/Mh/8BYF7AUL2BD8VphjV5S5NoUoSOAfHbRCmfW+6PuqFEsw4DNUP6x06n8h6g91jgWalDLop2pkkkvNgp69oPVdMb3EBz+q4Skn+LrWOomCUdssn/5QB02OwuAYJWTFRyRj3Ug1gXjNvhy1u+8hQAUqeMc3f0D3tpiP1AbLs8PDvdVjBn415ucgCZRgKgtP3LjMex7FP9suMOMAEVCKgAEFDVXCOkwIra24QVZQDW2g1VqrCOf6k0X8d2JhvNperAc9whdaZDb7Wg75j1Y2qGcF5xkF6EUiXXAiSSNJrurJ34htR0PFoIYDzhA7vVXPvwpAGYOefvSPPsSgyB7v1lxWiHnevanW/3CFc9+MhV0QvJwlj3i3conposABs3ZMaXGCkX5QiA0X3+liEQTUw0el4HTZzOx4CzZjwLIqq/xA6ovRl0t4DdmiayAFWAIhARuf3hnesDQJEHyAEii8ABqOvVQscPFFGGNem2mH5oK4HitrAKwAUugYbxczNUoUh87onUX//Hgt+GGVefFH4CQAAAAABJRU5ErkJggg=='

export const DANFE_FOOTER: NonNullable<DanfeOptions['footer']> = [
  [
    { src: OILIO_LOGO, alt: 'Oilio', height: 4.5, baseline: 340 / 441 },
    'oilio.com.br',
    '·',
    'um produto',
    { src: CBRL_LOGO, alt: 'cbrl.', height: 2.4 },
  ],
]

export type IssuerLogo = NonNullable<DanfeOptions['logo']>

export type IssuerBrand = { readonly logo?: IssuerLogo; readonly slug?: string }

export type LogoSource = (orgId: string) => Promise<IssuerBrand | undefined>

export const noLogo: LogoSource = () => Promise.resolve(undefined)

const LOGO_BUCKET = 'org-logos'
const LOGO_MAX_BYTES = 256 * 1024
const LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

const LEAD_LINES = ['Tem um negócio?', 'Venda, estoque e nota fiscal num lugar só.'] as const

export function leadUrl(slug: string | undefined, documentId?: string): string | null {
  if (!slug || !/^[a-z0-9-]{1,64}$/.test(slug)) return null
  const url = `https://oilio.com.br/n/${slug}`
  return documentId && /^[A-Za-z0-9_-]{1,64}$/.test(documentId) ? `${url}?d=${documentId}` : url
}

export function danfeOptions(brand: IssuerBrand | undefined, documentId?: string): DanfeOptions {
  const url = leadUrl(brand?.slug, documentId)
  return {
    footer: DANFE_FOOTER,
    ...(brand?.logo ? { logo: brand.logo } : {}),
    ...(url ? { promo: { url, lines: LEAD_LINES } } : {}),
  }
}

export function logoPath(url: unknown, orgId: string): string | null {
  if (typeof url !== 'string') return null
  const marker = `/storage/v1/object/public/${LOGO_BUCKET}/`
  const at = url.indexOf(marker)
  if (at < 0) return null
  const path = decodeURIComponent(url.slice(at + marker.length).split('?')[0] ?? '')
  return path.startsWith(`${orgId}/`) && !path.includes('..') ? path : null
}

export function receiptLogoPath(branding: unknown, orgId: string): string | null {
  if (typeof branding !== 'object' || branding === null) return null
  const { receiptLogoUrl, logoUrl } = branding as { receiptLogoUrl?: unknown; logoUrl?: unknown }
  return logoPath(receiptLogoUrl, orgId) ?? logoPath(logoUrl, orgId)
}

export function toDataUri(type: string, bytes: Uint8Array): string | null {
  if (!LOGO_TYPES.has(type) || bytes.length === 0 || bytes.length > LOGO_MAX_BYTES) return null
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return `data:${type};base64,${btoa(binary)}`
}

export function orgLogo(service: SupabaseClient): LogoSource {
  return async (orgId) => {
    try {
      const { data: org } = await service
        .from('orgs')
        .select('name, slug, branding')
        .eq('org_id', orgId)
        .maybeSingle()
      const slug = typeof org?.slug === 'string' ? org.slug : undefined
      const path = receiptLogoPath(org?.branding, orgId)
      if (!path) return { slug }
      const { data: file } = await service.storage.from(LOGO_BUCKET).download(path)
      if (!file) return { slug }
      const src = toDataUri(file.type, new Uint8Array(await file.arrayBuffer()))
      return src ? { slug, logo: { src, alt: String(org?.name ?? '') } } : { slug }
    } catch (error) {
      console.error('nfce logo skipped', error instanceof Error ? error.name : 'unknown')
      return undefined
    }
  }
}
