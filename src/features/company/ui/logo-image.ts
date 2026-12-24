import {
  ORG_LOGO_MAX_BYTES,
  ORG_LOGO_MAX_SIDE,
  fitWithin,
  toPrintLogo,
} from '@/features/company/core/org-logo'

const QUALITIES = [0.9, 0.8, 0.65, 0.5]
const UNREADABLE = 'Não foi possível ler essa imagem.'

async function drawFitted(file: File): Promise<HTMLCanvasElement | string> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return UNREADABLE
  const size = fitWithin(bitmap.width, bitmap.height, ORG_LOGO_MAX_SIDE)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return UNREADABLE
  ctx.drawImage(bitmap, 0, 0, size.width, size.height)
  bitmap.close()
  return canvas
}

export async function toWebpLogo(file: File): Promise<File | string> {
  const canvas = await drawFitted(file)
  if (typeof canvas === 'string') return canvas
  for (const quality of QUALITIES) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    )
    if (blob && blob.type === 'image/webp' && blob.size <= ORG_LOGO_MAX_BYTES) {
      return new File([blob], 'logo.webp', { type: 'image/webp' })
    }
  }
  return 'Não foi possível reduzir a imagem para 256 KB.'
}

export async function toHighContrastLogo(file: File): Promise<File | string> {
  const canvas = await drawFitted(file)
  if (typeof canvas === 'string') return canvas
  const ctx = canvas.getContext('2d')
  if (!ctx) return UNREADABLE
  const { pixels, box } = toPrintLogo(
    ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    canvas.width,
    canvas.height,
  )
  if (!box) return 'A imagem ficou em branco no alto contraste.'
  ctx.putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0)
  const crop = document.createElement('canvas')
  crop.width = box.width
  crop.height = box.height
  crop
    .getContext('2d')
    ?.drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height)
  const blob = await new Promise<Blob | null>((resolve) => crop.toBlob(resolve, 'image/png'))
  if (!blob || blob.size > ORG_LOGO_MAX_BYTES)
    return 'Não foi possível reduzir a imagem para 256 KB.'
  return new File([blob], 'logo.png', { type: 'image/png' })
}

export function putFile(input: HTMLInputElement | null, file: File) {
  if (!input) return
  const transfer = new DataTransfer()
  transfer.items.add(file)
  input.files = transfer.files
}
