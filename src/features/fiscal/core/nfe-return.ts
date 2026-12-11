import type { NfeDocument, ReturnedLine } from '@/domain'

export type ReturnableLine = {
  index: number
  name: string
  sold: number
  remaining: number
}

export type SoldItem = { kind: string; name: string; quantity: number }

export type NfeReturnInput = { orderId: string; documentId: string; items: ReturnedLine[] }

const LIVE = new Set(['pending', 'authorized'])

export function returnableLines(
  items: SoldItem[],
  documents: NfeDocument[],
  saleId: string,
): ReturnableLine[] {
  const returned = new Map<number, number>()
  for (const document of documents) {
    if (document.returnsId !== saleId || !LIVE.has(document.status)) continue
    for (const line of document.returnedItems) {
      returned.set(line.index, (returned.get(line.index) ?? 0) + line.quantity)
    }
  }
  return items.flatMap((item, index) =>
    item.kind === 'product'
      ? [
          {
            index,
            name: item.name,
            sold: item.quantity,
            remaining: Math.max(0, item.quantity - (returned.get(index) ?? 0)),
          },
        ]
      : [],
  )
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function returnedLine(name: string, value: string): ReturnedLine | string | null {
  const index = Number(name.slice('quantity-'.length))
  if (!Number.isInteger(index) || index < 0) return null
  const raw = value.trim().replace(',', '.')
  if (raw === '' || Number(raw) === 0) return null
  const quantity = Number(raw)
  if (!Number.isFinite(quantity) || quantity < 0) return 'Quantidade inválida'
  return { index, quantity }
}

export function parseNfeReturnForm(formData: FormData): NfeReturnInput | string {
  const orderId = text(formData, 'orderId')
  const documentId = text(formData, 'documentId')
  if (!orderId || !documentId) return 'Nota não informada'
  const items: ReturnedLine[] = []
  for (const [name, value] of formData.entries()) {
    if (!name.startsWith('quantity-') || typeof value !== 'string') continue
    const line = returnedLine(name, value)
    if (typeof line === 'string') return line
    if (line) items.push(line)
  }
  if (items.length === 0) return 'Informe a quantidade a devolver'
  return { orderId, documentId, items }
}
