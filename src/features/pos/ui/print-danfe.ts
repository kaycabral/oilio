'use client'

const FRAME_ID = 'pos-danfe-print'
const REMOVE_AFTER_MS = 60_000

export function danfeUrl(documentId: string): string {
  return `/api/fiscal-documents/${encodeURIComponent(documentId)}/danfe`
}

/**
 * @remarks Prints the DANFE without leaving the checkout. The app forbids
 * framing its own routes, so the receipt is fetched and printed from a
 * script-less frame; when that fails it opens in a new tab instead.
 */
export async function printDanfe(documentId: string): Promise<void> {
  const url = danfeUrl(documentId)
  try {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`danfe_${response.status}`)
    const html = await response.text()
    document.getElementById(FRAME_ID)?.remove()
    const frame = document.createElement('iframe')
    frame.id = FRAME_ID
    frame.title = 'Cupom'
    frame.setAttribute('sandbox', 'allow-modals allow-same-origin')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.position = 'fixed'
    frame.style.width = '0'
    frame.style.height = '0'
    frame.style.border = '0'
    frame.style.visibility = 'hidden'
    frame.addEventListener(
      'load',
      () => {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
        window.setTimeout(() => frame.remove(), REMOVE_AFTER_MS)
      },
      { once: true },
    )
    frame.srcdoc = html
    document.body.append(frame)
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}
