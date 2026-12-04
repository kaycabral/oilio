export const COLUMN_ATTR = 'data-agenda-column'

/** @remarks The professional column under `clientX` and its horizontal offset from the column `from` lives in; null when the point is outside every column. */
export function columnAtPoint(from: Element, clientX: number): { id: string; dx: number } | null {
  const own = from.closest(`[${COLUMN_ATTR}]`)
  const grid = from.closest('[data-slot="agenda-grid"]')
  if (!own || !grid) return null
  const ownLeft = own.getBoundingClientRect().left
  for (const column of grid.querySelectorAll(`[${COLUMN_ATTR}]`)) {
    const box = column.getBoundingClientRect()
    const id = column.getAttribute(COLUMN_ATTR)
    if (id && clientX >= box.left && clientX < box.right) return { id, dx: box.left - ownLeft }
  }
  return null
}
