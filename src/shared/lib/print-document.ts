'use client'

const FRAME_ID = 'print-document'
const REMOVE_AFTER_MS = 60_000

/** @remarks Phones and tablets print the page behind a hidden frame instead of the frame, so there the document gets its own tab. Call it inside the click: a tab opened after an await is blocked. */
export function openPrintTab(): Window | null {
  return window.matchMedia('(pointer: coarse)').matches ? window.open('', '_blank') : null
}

async function printInTab(tab: Window, html: string): Promise<void> {
  tab.document.documentElement.innerHTML = html
  await Promise.allSettled([...tab.document.images].map((image) => image.decode()))
  tab.focus()
  tab.print()
}

function printInFrame(title: string, html: string): Promise<void> {
  document.getElementById(FRAME_ID)?.remove()
  const frame = document.createElement('iframe')
  frame.id = FRAME_ID
  frame.title = title
  frame.setAttribute('sandbox', 'allow-modals allow-same-origin')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.position = 'fixed'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  frame.style.visibility = 'hidden'
  const printed = new Promise<void>((resolve) => {
    frame.addEventListener(
      'load',
      () => {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
        window.setTimeout(() => frame.remove(), REMOVE_AFTER_MS)
        resolve()
      },
      { once: true },
    )
  })
  frame.srcdoc = html
  document.body.append(frame)
  return printed
}

/**
 * @remarks Prints one of the app's own HTML documents without leaving the
 * screen, resolving after the print dialog. The app forbids framing its own routes, so the document is fetched and
 * printed from a script-less frame. False when it could not be loaded.
 */
export async function printDocument(
  url: string,
  { title, tab = null }: { title: string; tab?: Window | null },
): Promise<boolean> {
  try {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`print_${response.status}`)
    const html = await response.text()
    if (tab) await printInTab(tab, html)
    else await printInFrame(title, html)
    return true
  } catch {
    tab?.close()
    return false
  }
}
