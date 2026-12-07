import { loadPublicQuote } from '@/features/orders/adapters/public-quote'
import { PublicQuoteView } from '@/features/orders/ui/PublicQuoteView'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { Suspense } from 'react'

type PageProps = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const quote = await loadPublicQuote((await params).token)
  return {
    title: quote ? `Orçamento #${quote.number} · ${quote.storeName}` : 'Orçamento',
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  }
}

export default function QuotePage(props: PageProps) {
  return (
    <Suspense fallback={null}>
      <QuotePageContent {...props} />
    </Suspense>
  )
}

async function QuotePageContent({ params }: PageProps) {
  await connection()
  const quote = await loadPublicQuote((await params).token)
  if (!quote) notFound()
  return <PublicQuoteView quote={quote} />
}
