export const ORG_LOGO_BUCKET = 'org-logos'
export const ORG_LOGO_MAX_BYTES = 256 * 1024
export const ORG_LOGO_INPUT_MAX_BYTES = 5 * 1024 * 1024
export const ORG_LOGO_MAX_SIDE = 512

const EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
} as const

export type OrgLogoMime = keyof typeof EXTENSIONS

export function isOrgLogoMime(value: string): value is OrgLogoMime {
  return Object.hasOwn(EXTENSIONS, value)
}

export type OrgLogoCheck = { ok: true; mime: OrgLogoMime } | { ok: false; error: string }

export function checkOrgLogoFile(file: { type: string; size: number }): OrgLogoCheck {
  if (!isOrgLogoMime(file.type)) return { ok: false, error: 'Envie uma imagem PNG, JPG ou WebP.' }
  if (file.size <= 0) return { ok: false, error: 'Arquivo vazio.' }
  if (file.size > ORG_LOGO_MAX_BYTES)
    return { ok: false, error: 'A logo deve ter no máximo 256 KB.' }
  return { ok: true, mime: file.type }
}

export function checkOrgLogoInput(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return 'Envie uma imagem PNG, JPG ou WebP.'
  }
  if (file.size > ORG_LOGO_INPUT_MAX_BYTES) return 'A imagem deve ter no máximo 5 MB.'
  return null
}

export function orgLogoPath(orgId: string, mime: OrgLogoMime, now: number): string {
  return `${orgId}/logo-${now}.${EXTENSIONS[mime]}`
}

export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function orgLogoPathFromUrl(url: string | null, orgId: string): string | null {
  if (!url) return null
  const marker = `/storage/v1/object/public/${ORG_LOGO_BUCKET}/`
  const at = url.indexOf(marker)
  if (at < 0) return null
  const path = decodeURIComponent(url.slice(at + marker.length).split('?')[0] ?? '')
  return path.startsWith(`${orgId}/`) && !path.includes('..') ? path : null
}
