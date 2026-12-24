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

export type OrgLogoKind = 'public' | 'receipt'

export const ORG_LOGO_FIELDS = {
  public: 'logoUrl',
  receipt: 'receiptLogoUrl',
} as const satisfies Record<OrgLogoKind, string>

export function parseOrgLogoKind(value: unknown): OrgLogoKind {
  return value === 'receipt' ? 'receipt' : 'public'
}

export function orgLogoPath(
  orgId: string,
  mime: OrgLogoMime,
  now: number,
  kind: OrgLogoKind = 'public',
): string {
  return `${orgId}/${kind === 'receipt' ? 'receipt' : 'logo'}-${now}.${EXTENSIONS[mime]}`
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

const PRINT_THRESHOLD = 140

function luminance(rgba: Uint8ClampedArray, pixel: number): number {
  const at = pixel * 4
  const alpha = (rgba[at + 3] ?? 255) / 255
  const value = 0.299 * (rgba[at] ?? 0) + 0.587 * (rgba[at + 1] ?? 0) + 0.114 * (rgba[at + 2] ?? 0)
  return value * alpha + 255 * (1 - alpha)
}

function borderIsDark(rgba: Uint8ClampedArray, width: number, height: number): boolean {
  let sum = 0
  let count = 0
  for (let x = 0; x < width; x++) {
    sum += luminance(rgba, x) + luminance(rgba, (height - 1) * width + x)
    count += 2
  }
  for (let y = 0; y < height; y++) {
    sum += luminance(rgba, y * width) + luminance(rgba, y * width + width - 1)
    count += 2
  }
  return sum / count < PRINT_THRESHOLD
}

export type PrintLogo = {
  pixels: Uint8ClampedArray<ArrayBuffer>
  box: { x: number; y: number; width: number; height: number } | null
}

export function toPrintLogo(rgba: Uint8ClampedArray, width: number, height: number): PrintLogo {
  const invert = borderIsDark(rgba, width, height)
  const pixels = new Uint8ClampedArray(width * height * 4)
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x
      const light = luminance(rgba, pixel) > PRINT_THRESHOLD
      const ink = invert ? light : !light
      const value = ink ? 0 : 255
      pixels.set([value, value, value, 255], pixel * 4)
      if (ink) {
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
    }
  }
  const box =
    maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
  return { pixels, box }
}

export function receiptLogoStatus(input: {
  drafting: boolean
  receiptLogoUrl: string | null
  publicLogoUrl: string | null
}): string {
  if (input.drafting) return 'Prévia de como sai no cupom. Confira antes de salvar.'
  if (input.receiptLogoUrl) return 'Logo própria do cupom, impressa em tons de cinza.'
  if (input.publicLogoUrl) return 'Usando a logo do negócio, impressa em tons de cinza.'
  return 'Sem logo no cupom. Envie uma, se quiser.'
}
