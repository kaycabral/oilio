'use client'

import { printDocument } from '@/shared/lib/print-document'

export function danfeUrl(documentId: string): string {
  return `/api/fiscal-documents/${encodeURIComponent(documentId)}/danfe`
}

/** @remarks Prints the DANFE without leaving the checkout; when that fails it opens in a new tab instead. */
export async function printDanfe(documentId: string): Promise<void> {
  const url = danfeUrl(documentId)
  if (!(await printDocument(url, { title: 'Cupom' }))) window.open(url, '_blank', 'noopener')
}
